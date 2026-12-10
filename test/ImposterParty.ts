import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { ConfidentialTestUSD, ImposterParty, MockYieldVault, TestUSD } from "../types";

const STAKE = 10_000_000n; // 10 tokens
const RATE = 83_333_333_333_333n; // 0.5% per minute
const IMPOSTER_CARD = 255n;
const NONE = 255;

enum Phase { None, Lobby, Clues, Voting, Tallying, RoleReveal, FinalReveal, Settled, Cancelled }

describe("ImposterParty (4-10 players, rounds, eliminations)", function () {
  let s: HardhatEthersSigner[];
  let treasury: HardhatEthersSigner;
  let outsider: HardhatEthersSigner;
  let players: HardhatEthersSigner[];
  let token: TestUSD;
  let vault: MockYieldVault;
  let cToken: ConfidentialTestUSD;
  let game: ImposterParty;
  let gameAddr: string;

  before(async function () {
    s = await ethers.getSigners();
    players = s.slice(1, 11); // 10 seats
    outsider = s[11];
    treasury = s[12];
  });

  beforeEach(async function () {
    if (!fhevm.isMock) this.skip();
    token = await (await ethers.getContractFactory("TestUSD")).deploy();
    vault = await (await ethers.getContractFactory("MockYieldVault")).deploy(await token.getAddress(), RATE);
    cToken = await (await ethers.getContractFactory("ConfidentialTestUSD")).deploy(await token.getAddress());
    game = await (await ethers.getContractFactory("ImposterParty")).deploy(
      await token.getAddress(), await vault.getAddress(), await cToken.getAddress(), treasury.address);
    gameAddr = await game.getAddress();
    await token.mint(await vault.getAddress(), 10_000_000_000n); // yield reserve
    for (const p of [...players, outsider]) {
      await token.connect(p).faucet();
      await token.connect(p).approve(gameAddr, ethers.MaxUint256);
    }
  });

  async function room(n: number, size = n): Promise<bigint> {
    const id = await game.nextRoomId();
    await game.createRoom(STAKE, size);
    for (let i = 0; i < n; i++) await game.connect(players[i]).joinRoom(id);
    return id;
  }

  async function cards(id: bigint, n: number): Promise<bigint[]> {
    const out: bigint[] = [];
    for (let i = 0; i < n; i++) {
      const h = await game.connect(players[i]).getMyCard(id);
      out.push(await fhevm.userDecryptEuint(FhevmType.euint8, h, gameAddr, players[i]));
    }
    return out;
  }
  const imposters = (c: bigint[]) => c.map((v, i) => (v === IMPOSTER_CARD ? i : -1)).filter((i) => i >= 0);

  /** Every player still in gives a clue until voting opens. */
  async function clueUntilVote(id: bigint) {
    for (let guard = 0; guard < 60; guard++) {
      const r = await game.getRoom(id);
      if (Number(r.phase) !== Phase.Clues) return;
      await game.connect(players[Number(r.clueTurn)]).submitClue(id, `c${r.clueRound}-${r.clueTurn}`);
    }
    throw new Error("clues never ended");
  }

  /** Players still in vote for `target(seat)`, then the tally is decrypted and finalized. Returns who is out. */
  async function voteRound(id: bigint, target: (seat: number) => number): Promise<number> {
    const r = await game.getRoom(id);
    for (let i = 0; i < Number(r.joined); i++) {
      if (r.eliminated[i]) continue;
      const enc = await fhevm.createEncryptedInput(gameAddr, players[i].address).add8(target(i)).encrypt();
      await game.connect(players[i]).vote(id, enc.handles[0], enc.inputProof);
    }
    await game.requestTally(id);
    const t = await fhevm.publicDecrypt([...(await game.tallyHandles(id))]);
    await game.finalizeTally(id, t.abiEncodedClearValues, t.decryptionProof);
    const after = await game.getRoom(id);
    if (Number(after.phase) === Phase.RoleReveal) {
      const role = await fhevm.publicDecrypt([...(await game.roleHandle(id))]);
      await game.finalizeRole(id, role.abiEncodedClearValues, role.decryptionProof);
    }
    return Number(after.lastEliminated);
  }

  async function finish(id: bigint) {
    expect(Number((await game.getRoom(id)).phase)).to.equal(Phase.FinalReveal);
    const f = await fhevm.publicDecrypt([...(await game.finalHandles(id))]);
    return game.finalizeGame(id, f.abiEncodedClearValues, f.decryptionProof);
  }

  async function cBal(p: HardhatEthersSigner): Promise<bigint> {
    const h = await cToken.confidentialBalanceOf(p.address);
    if (h === ethers.ZeroHash) return 0n;
    return fhevm.userDecryptEuint(FhevmType.euint64, h, await cToken.getAddress(), p);
  }

  it("rules: imposters and vote rounds by table size", async function () {
    const expected: Record<number, [number, number]> = { 4: [1, 1], 5: [1, 2], 6: [1, 2], 7: [1, 3], 8: [2, 3], 9: [2, 4], 10: [2, 4] };
    for (const [n, [imp, rounds]] of Object.entries(expected)) {
      expect(await game.impostersFor(Number(n))).to.equal(imp);
      expect(await game.voteRoundsFor(Number(n))).to.equal(rounds);
    }
    await expect(game.createRoom(STAKE, 3)).to.be.revertedWithCustomError(game, "BadSize");
    await expect(game.createRoom(STAKE, 11)).to.be.revertedWithCustomError(game, "BadSize");
  });

  for (const n of [4, 7, 8, 10]) {
    it(`deals ${n} players: the right number of distinct imposters, everyone else shares one word`, async function () {
      const id = await room(n);
      const c = await cards(id, n);
      const imps = imposters(c);
      expect(imps.length).to.equal(n >= 8 ? 2 : 1);
      const words = c.filter((v) => v !== IMPOSTER_CARD);
      expect(new Set(words).size).to.equal(1);
      expect(words[0]).to.be.lessThan(32n);
      const r = await game.getRoom(id);
      expect(Number(r.phase)).to.equal(Phase.Clues);
      expect(r.numImposters).to.equal(imps.length);
    });
  }

  it("two imposters never land on the same seat (10 deals)", async function () {
    for (let k = 0; k < 10; k++) {
      const id = await room(8);
      expect(imposters(await cards(id, 8)).length).to.equal(2);
    }
  });

  it("only you can decrypt your card", async function () {
    const id = await room(4);
    const h = await game.connect(players[0]).getMyCard(id);
    await expect(fhevm.userDecryptEuint(FhevmType.euint8, h, gameAddr, players[1])).to.be.rejected;
    await expect(game.connect(outsider).getMyCard(id)).to.be.revertedWithCustomError(game, "NotPlayer");
  });

  it("4 players: two clue rounds, then one vote that catches the imposter; crew split the yield", async function () {
    const id = await room(4);
    const imp = imposters(await cards(id, 4))[0];
    // Round 0 and round 1 clues, in seat order; out-of-turn clues are refused.
    await expect(game.connect(players[1]).submitClue(id, "x")).to.be.revertedWithCustomError(game, "NotYourTurn");
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) {
        expect(Number((await game.getRoom(id)).phase)).to.equal(Phase.Clues);
        await game.connect(players[i]).submitClue(id, `r${round}s${i}`);
      }
    }
    const book = await game.getClues(id);
    expect(book[1][3]).to.equal("r1s3");
    expect(Number((await game.getRoom(id)).phase)).to.equal(Phase.Voting);

    await time.increase(120);
    const out = await voteRound(id, (i) => (i === imp ? (imp + 1) % 4 : imp));
    expect(out).to.equal(imp);
    const r = await game.getRoom(id);
    expect(r.lastWasImposter).to.equal(true);
    expect(r.crewWon).to.equal(true);
    await expect(finish(id)).to.emit(game, "Settled");

    const settled = await game.getRoom(id);
    expect(settled.revealedImp1).to.equal(imp);
    expect(settled.revealedImp2).to.equal(NONE);
    let total = 0n;
    for (let i = 0; i < 4; i++) {
      const b = await cBal(players[i]);
      total += b;
      if (i === imp) expect(b).to.equal(STAKE);
      else expect(b).to.be.greaterThan(STAKE);
    }
    expect(total).to.be.greaterThan(STAKE * 4n);
  });

  it("6 players: a wrong vote removes a crew member, the game goes on, then the crew catches the imposter", async function () {
    const id = await room(6);
    const imp = imposters(await cards(id, 6))[0];
    const innocent = imp === 0 ? 1 : 0;
    await clueUntilVote(id);
    expect(await voteRound(id, () => innocent)).to.equal(innocent);
    let r = await game.getRoom(id);
    expect(r.lastWasImposter).to.equal(false);
    expect(Number(r.phase)).to.equal(Phase.Clues); // 1 more clue round before the next vote
    expect(r.aliveCount).to.equal(5);
    expect(r.clueRound).to.equal(2);

    // The eliminated player is skipped in the clue order and cannot vote.
    await clueUntilVote(id);
    const book = await game.getClues(id);
    expect(book[2][innocent]).to.equal("");
    const enc = await fhevm.createEncryptedInput(gameAddr, players[innocent].address).add8(imp).encrypt();
    await expect(game.connect(players[innocent]).vote(id, enc.handles[0], enc.inputProof)).to.be.revertedWithCustomError(game, "Eliminated_");

    expect(await voteRound(id, (i) => (i === imp ? innocent : imp))).to.equal(imp);
    r = await game.getRoom(id);
    expect(r.crewWon).to.equal(true);
    expect(r.voteRound).to.equal(2);
    await finish(id);
    expect(await cBal(players[innocent])).to.be.greaterThan(STAKE); // crew members who were voted out still win
    expect(await cBal(players[imp])).to.equal(STAKE);
  });

  it("a tie removes nobody and the next round starts", async function () {
    const id = await room(5);
    const c = await cards(id, 5);
    const imp = imposters(c)[0];
    await clueUntilVote(id);
    // Seats 0 and 1 get 2 votes each, seat 2 gets 1: a tie at the top.
    const target = (i: number) => [1, 0, 0, 1, 2][i];
    expect(await voteRound(id, target)).to.equal(NONE);
    const r = await game.getRoom(id);
    expect(Number(r.phase)).to.equal(Phase.Clues);
    expect(r.aliveCount).to.equal(5);
    expect(r.voteRound).to.equal(1);
    expect([...r.lastTally].slice(0, 5).map(Number)).to.deep.equal([2, 2, 1, 0, 0]);
    void imp;
  });

  it("8 players, 2 imposters: they survive every vote round and split the yield", async function () {
    const id = await room(8);
    const imps = imposters(await cards(id, 8));
    const crew = [...Array(8).keys()].filter((i) => !imps.includes(i));
    for (let round = 0; round < 3; round++) {
      await clueUntilVote(id);
      const victim = crew[round];
      expect(await voteRound(id, () => victim)).to.equal(victim);
    }
    const r = await game.getRoom(id);
    expect(r.voteRound).to.equal(3);
    expect(r.crewWon).to.equal(false);
    await finish(id);
    const settled = await game.getRoom(id);
    expect([Number(settled.revealedImp1), Number(settled.revealedImp2)].sort()).to.deep.equal([...imps].sort());
    for (const i of imps) expect(await cBal(players[i])).to.be.greaterThan(STAKE);
    for (const i of crew) expect(await cBal(players[i])).to.equal(STAKE);
  });

  it("10 players: catching both imposters wins for the crew", async function () {
    const id = await room(10);
    const imps = imposters(await cards(id, 10));
    for (const target of imps) {
      await clueUntilVote(id);
      expect(await voteRound(id, () => target)).to.equal(target);
    }
    const r = await game.getRoom(id);
    expect(r.impostersCaught).to.equal(2);
    expect(r.crewWon).to.equal(true);
    await finish(id);
    for (let i = 0; i < 10; i++) {
      if (imps.includes(i)) expect(await cBal(players[i])).to.equal(STAKE);
      else expect(await cBal(players[i])).to.be.greaterThan(STAKE);
    }
  });

  it("imposters win when the vote rounds run out (5 players, 2 rounds)", async function () {
    // 5 players get 2 vote rounds; voting out a crew member both times leaves the imposter in.
    const id = await room(5);
    const imp = imposters(await cards(id, 5))[0];
    const crew = [0, 1, 2, 3, 4].filter((i) => i !== imp);
    await clueUntilVote(id);
    await voteRound(id, () => crew[0]);
    await clueUntilVote(id);
    await voteRound(id, () => crew[1]);
    const r = await game.getRoom(id);
    expect(r.crewWon).to.equal(false);
    await finish(id);
    expect(await cBal(players[imp])).to.be.greaterThan(STAKE);
  });

  it("host can start early with at least 4; others only after the lobby deadline; small rooms can be cancelled", async function () {
    const id = await room(5, 10);
    await expect(game.connect(players[0]).startGame(id)).to.be.revertedWithCustomError(game, "TooEarly");
    await game.startGame(id); // s[0] is the host
    expect((await game.getRoom(id)).numImposters).to.equal(1);
    expect(imposters(await cards(id, 5)).length).to.equal(1);

    const small = await room(3, 6);
    await expect(game.startGame(small)).to.be.revertedWithCustomError(game, "NotEnoughPlayers");
    await expect(game.cancelRoom(small)).to.be.revertedWithCustomError(game, "TooEarly");
    await time.increase(31 * 60);
    await game.cancelRoom(small);
    for (let i = 0; i < 3; i++) expect(await cBal(players[i])).to.be.gte(STAKE);
  });

  it("packed tally: out-of-range votes count for nobody and never spill into another seat", async function () {
    const id = await room(6);
    await clueUntilVote(id);
    // Seats 0-2 vote for seat 6, 15 and 255 (no such seats); seats 3-5 all vote for seat 5.
    const target = (i: number) => [6, 15, 255, 5, 5, 5][i];
    expect(await voteRound(id, target)).to.equal(5);
    const r = await game.getRoom(id);
    expect([...r.lastTally].slice(0, 6).map(Number)).to.deep.equal([0, 0, 0, 0, 0, 3]);
  });

  it("packed tally: 10 votes for one seat are counted exactly", async function () {
    const id = await room(10);
    await clueUntilVote(id);
    expect(await voteRound(id, () => 9)).to.equal(9);
    expect(Number((await game.getRoom(id)).lastTally[9])).to.equal(10);
  });

  it("rejects a tampered tally", async function () {
    const id = await room(4);
    await clueUntilVote(id);
    await time.increase(6 * 60);
    await game.requestTally(id);
    const t = await fhevm.publicDecrypt([...(await game.tallyHandles(id))]);
    const forged = ethers.AbiCoder.defaultAbiCoder().encode(["uint8", "uint8", "uint8", "uint8"], [4, 0, 0, 0]);
    await expect(game.finalizeTally(id, forged, t.decryptionProof)).to.be.reverted;
    await game.finalizeTally(id, t.abiEncodedClearValues, t.decryptionProof);
    expect((await game.getRoom(id)).lastEliminated).to.equal(NONE); // nobody voted
  });
});
