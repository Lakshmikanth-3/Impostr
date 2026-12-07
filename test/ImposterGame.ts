import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { ConfidentialTestUSD, ImposterGame, MockYieldVault, TestUSD } from "../types";

const STAKE = 10_000_000n; // 10 tUSD
const RATE = 83_333_333_333_333n; // 0.5% per minute, 1e18-scaled per second
const IMPOSTER_CARD = 255n;

describe("ImposterGame", function () {
  let s: HardhatEthersSigner[];
  let treasury: HardhatEthersSigner;
  let outsider: HardhatEthersSigner;
  let players: HardhatEthersSigner[];
  let token: TestUSD;
  let vault: MockYieldVault;
  let cToken: ConfidentialTestUSD;
  let game: ImposterGame;
  let gameAddr: string;

  before(async function () {
    s = await ethers.getSigners();
    treasury = s[9];
    outsider = s[8];
    players = s.slice(1, 6); // 5 candidates, 4 seats
  });

  beforeEach(async function () {
    if (!fhevm.isMock) this.skip();
    token = await (await ethers.getContractFactory("TestUSD")).deploy();
    vault = await (await ethers.getContractFactory("MockYieldVault")).deploy(await token.getAddress(), RATE);
    cToken = await (await ethers.getContractFactory("ConfidentialTestUSD")).deploy(await token.getAddress());
    game = await (
      await ethers.getContractFactory("ImposterGame")
    ).deploy(await token.getAddress(), await vault.getAddress(), await cToken.getAddress(), treasury.address);
    gameAddr = await game.getAddress();
    await token.mint(await vault.getAddress(), 1_000_000_000n); // yield reserve
    for (const p of [...players, outsider]) {
      await token.connect(p).faucet();
      await token.connect(p).approve(gameAddr, ethers.MaxUint256);
    }
  });

  async function newRoom(n = 4): Promise<bigint> {
    const id = await game.nextRoomId();
    await game.createRoom(STAKE);
    for (let i = 0; i < n; i++) await game.connect(players[i]).joinRoom(id);
    return id;
  }

  async function cardOf(id: bigint, p: HardhatEthersSigner): Promise<bigint> {
    const h = await game.connect(p).getMyCard(id);
    return fhevm.userDecryptEuint(FhevmType.euint8, h, gameAddr, p);
  }

  /// Decrypts a player's ctUSD balance as that player (only they are on the ACL).
  async function cBal(p: HardhatEthersSigner): Promise<bigint> {
    const h = await cToken.confidentialBalanceOf(p.address);
    if (h === ethers.ZeroHash) return 0n;
    return fhevm.userDecryptEuint(FhevmType.euint64, h, await cToken.getAddress(), p);
  }

  async function imposterOf(id: bigint): Promise<number> {
    for (let i = 0; i < 4; i++) if ((await cardOf(id, players[i])) === IMPOSTER_CARD) return i;
    throw new Error("no imposter");
  }

  async function allClues(id: bigint) {
    for (let i = 0; i < 4; i++) await game.connect(players[i]).submitClue(id, `clue${i}`);
  }

  async function castVote(id: bigint, p: HardhatEthersSigner, seat: number) {
    const enc = await fhevm.createEncryptedInput(gameAddr, p.address).add8(seat).encrypt();
    return game.connect(p).vote(id, enc.handles[0], enc.inputProof);
  }

  async function reveal(id: bigint) {
    await game.requestReveal(id);
    const handles = await game.revealHandles(id);
    const res = await fhevm.publicDecrypt([...handles]);
    return { cleartexts: res.abiEncodedClearValues, proof: res.decryptionProof };
  }

  async function playTo(id: bigint, votes: (number | null)[]) {
    await allClues(id);
    for (let i = 0; i < 4; i++) if (votes[i] !== null) await castVote(id, players[i], votes[i]!);
    if (votes.some((v) => v === null)) await time.increase(5 * 60);
    const { cleartexts, proof } = await reveal(id);
    return game.finalizeReveal(id, cleartexts, proof);
  }

  describe("join", function () {
    it("pulls the stake, assigns seats, deposits to the vault", async function () {
      const id = await newRoom(2);
      const r = await game.getRoom(id);
      expect(r.joined).to.eq(2);
      expect(r.players[0]).to.eq(players[0].address);
      expect(r.players[1]).to.eq(players[1].address);
      expect(await vault.balanceOf(gameAddr)).to.eq(r.shares);
      expect(await token.balanceOf(players[0].address)).to.eq(1_000_000_000n - STAKE);
    });

    it("rejects double join and 5th join", async function () {
      const id = await game.nextRoomId();
      await game.createRoom(STAKE);
      await game.connect(players[0]).joinRoom(id);
      await expect(game.connect(players[0]).joinRoom(id)).to.be.revertedWithCustomError(game, "AlreadyJoined");
      for (let i = 1; i < 4; i++) await game.connect(players[i]).joinRoom(id);
      await expect(game.connect(players[4]).joinRoom(id)).to.be.revertedWithCustomError(game, "WrongPhase");
    });

    it("rejects zero stake", async function () {
      await expect(game.createRoom(0)).to.be.revertedWithCustomError(game, "BadStake");
    });
  });

  describe("deal", function () {
    it("deals exactly one imposter card; the other 3 share one word in range", async function () {
      const id = await newRoom();
      expect((await game.getRoom(id)).phase).to.eq(2n); // Clues
      const cards: bigint[] = [];
      for (let i = 0; i < 4; i++) cards.push(await cardOf(id, players[i])); // mock decrypts must be sequential
      expect(cards.filter((c) => c === IMPOSTER_CARD).length).to.eq(1);
      const words = cards.filter((c) => c !== IMPOSTER_CARD);
      expect(new Set(words).size).to.eq(1);
      expect(words[0]).to.be.lessThan(32n);
    });

    it("ACL: a player cannot decrypt another player's card; outsiders cannot read any", async function () {
      const id = await newRoom();
      const bobCard = await game.connect(players[1]).getMyCard(id);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, bobCard, gameAddr, players[0])).to.be.rejected;
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, bobCard, gameAddr, outsider)).to.be.rejected;
      await expect(game.connect(outsider).getMyCard(id)).to.be.revertedWithCustomError(game, "NotPlayer");
    });

    it("randomness: every seat is the imposter at least once across 50 rooms", async function () {
      this.timeout(600_000);
      const seen = new Set<number>();
      for (let k = 0; k < 50 && seen.size < 4; k++) seen.add(await imposterOf(await newRoom()));
      expect(seen.size).to.eq(4);
    });
  });

  describe("clues", function () {
    it("enforces turn order and length, then opens voting", async function () {
      const id = await newRoom();
      await expect(game.connect(players[1]).submitClue(id, "x")).to.be.revertedWithCustomError(game, "NotYourTurn");
      await expect(game.connect(players[0]).submitClue(id, "x".repeat(25))).to.be.revertedWithCustomError(
        game,
        "ClueTooLong",
      );
      await expect(game.connect(outsider).submitClue(id, "x")).to.be.revertedWithCustomError(game, "NotPlayer");
      await allClues(id);
      const r = await game.getRoom(id);
      expect(r.phase).to.eq(3n);
      expect(r.clues[2]).to.eq("clue2");
    });

    it("skip works only after the clue deadline", async function () {
      const id = await newRoom();
      await game.connect(players[0]).submitClue(id, "hot");
      await expect(game.skipClue(id)).to.be.revertedWithCustomError(game, "TooEarly");
      await time.increase(10 * 60);
      await game.connect(outsider).skipClue(id);
      const r = await game.getRoom(id);
      expect(r.phase).to.eq(3n);
      expect(r.clues[0]).to.eq("hot");
      expect(r.clues[3]).to.eq("");
    });
  });

  describe("votes", function () {
    it("rejects double votes, non-players and late votes", async function () {
      const id = await newRoom();
      await allClues(id);
      await castVote(id, players[0], 1);
      await expect(castVote(id, players[0], 2)).to.be.revertedWithCustomError(game, "AlreadyVoted");
      await expect(castVote(id, outsider, 1)).to.be.revertedWithCustomError(game, "NotPlayer");
      await time.increase(5 * 60);
      await expect(castVote(id, players[1], 1)).to.be.revertedWithCustomError(game, "TooLate");
    });

    it("counts out-of-range votes as blank", async function () {
      const id = await newRoom();
      await allClues(id);
      await castVote(id, players[0], 1);
      await castVote(id, players[1], 200);
      await castVote(id, players[2], 4);
      await castVote(id, players[3], 1);
      await playRevealOnly(id);
      expect((await game.getRoom(id)).revealedVotes.map(Number)).to.deep.eq([0, 2, 0, 0]);
    });

    it("reveal is refused before all votes or the deadline", async function () {
      const id = await newRoom();
      await allClues(id);
      await castVote(id, players[0], 1);
      await expect(game.requestReveal(id)).to.be.revertedWithCustomError(game, "TooEarly");
    });
  });

  async function playRevealOnly(id: bigint) {
    const { cleartexts, proof } = await reveal(id);
    await game.finalizeReveal(id, cleartexts, proof);
  }

  describe("tally (pure)", function () {
    it("crew win, imposter win, tie, zero votes", async function () {
      expect(await game.computeCrewWon([0, 3, 1, 0], 1)).to.eq(true);
      expect(await game.computeCrewWon([0, 3, 1, 0], 2)).to.eq(false);
      expect(await game.computeCrewWon([2, 2, 0, 0], 0)).to.eq(false);
      expect(await game.computeCrewWon([0, 0, 0, 0], 0)).to.eq(false);
      expect(await game.computeCrewWon([1, 0, 2, 1], 2)).to.eq(true);
    });
  });

  describe("reveal and settlement", function () {
    it("crew win: principals back, yield split 3 ways, dust to treasury", async function () {
      const id = await newRoom();
      const imp = await imposterOf(id);
      const word = await cardOf(id, players[(imp + 1) % 4]);
      await time.increase(5 * 60);
      const tBefore = await token.balanceOf(treasury.address);

      await expect(playTo(id, [imp, imp, imp, (imp + 1) % 4])).to.emit(game, "Settled");

      const r = await game.getRoom(id);
      expect(r.phase).to.eq(5n);
      expect(r.crewWon).to.eq(true);
      expect(r.revealedImposter).to.eq(imp);
      expect(BigInt(r.revealedWord)).to.eq(word);

      const gains: bigint[] = [];
      for (let i = 0; i < 4; i++) gains.push(await cBal(players[i]));
      const dust = (await token.balanceOf(treasury.address)) - tBefore;
      expect(gains[imp]).to.eq(STAKE);
      const crew = gains.filter((_, i) => i !== imp);
      expect(new Set(crew).size).to.eq(1);
      expect(crew[0]).to.be.greaterThan(STAKE);
      expect(dust).to.be.lessThan(3n);
      expect(await token.balanceOf(gameAddr)).to.eq(0n);
      expect(await vault.balanceOf(gameAddr)).to.eq(0n);
    });

    it("imposter win (wrong accusation): imposter takes all the yield", async function () {
      const id = await newRoom();
      const imp = await imposterOf(id);
      const wrong = (imp + 1) % 4;
      await time.increase(60);
      await playTo(id, [wrong, wrong, wrong, wrong]);
      const r = await game.getRoom(id);
      expect(r.crewWon).to.eq(false);
      for (let i = 0; i < 4; i++) {
        const gain = await cBal(players[i]);
        if (i === imp) expect(gain).to.be.greaterThan(STAKE);
        else expect(gain).to.eq(STAKE);
      }
    });

    it("payouts are ERC-7984: only the owner can decrypt their ctUSD balance", async function () {
      const id = await newRoom();
      await playTo(id, [0, 0, 0, 0]);
      const h = await cToken.confidentialBalanceOf(players[0].address);
      const cAddr = await cToken.getAddress();
      expect(await fhevm.userDecryptEuint(FhevmType.euint64, h, cAddr, players[0])).to.be.greaterThanOrEqual(STAKE);
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, h, cAddr, players[1])).to.be.rejected;
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, h, cAddr, outsider)).to.be.rejected;
      expect(await token.balanceOf(gameAddr)).to.eq(0n);
    });

    it("nobody votes: imposter wins after the deadline", async function () {
      const id = await newRoom();
      await playTo(id, [null, null, null, null]);
      const r = await game.getRoom(id);
      expect(r.crewWon).to.eq(false);
      expect(r.revealedVotes.map(Number)).to.deep.eq([0, 0, 0, 0]);
    });

    it("rejects tampered cleartexts and a bad proof", async function () {
      const id = await newRoom();
      await allClues(id);
      for (let i = 0; i < 4; i++) await castVote(id, players[i], 0);
      const { cleartexts, proof } = await reveal(id);
      const coder = ethers.AbiCoder.defaultAbiCoder();
      const vals = coder.decode(["uint8", "uint8", "uint8", "uint8", "uint8", "uint8"], cleartexts);
      const forged = coder.encode(
        ["uint8", "uint8", "uint8", "uint8", "uint8", "uint8"],
        [(Number(vals[0]) + 1) % 4, vals[1], vals[2], vals[3], vals[4], vals[5]],
      );
      await expect(game.finalizeReveal(id, forged, proof)).to.be.reverted;
      await expect(game.finalizeReveal(id, cleartexts, "0x")).to.be.reverted;
      await game.finalizeReveal(id, cleartexts, proof);
      await expect(game.finalizeReveal(id, cleartexts, proof)).to.be.revertedWithCustomError(game, "WrongPhase");
    });
  });

  describe("cancel", function () {
    it("only in Lobby after the deadline; refunds every joined player", async function () {
      const id = await newRoom(3);
      await expect(game.cancelRoom(id)).to.be.revertedWithCustomError(game, "TooEarly");
      await time.increase(30 * 60);
      await expect(game.connect(players[3]).joinRoom(id)).to.be.revertedWithCustomError(game, "TooLate");
      await game.connect(outsider).cancelRoom(id);
      for (let i = 0; i < 3; i++) expect(await cBal(players[i])).to.be.greaterThanOrEqual(STAKE);
      expect(await cBal(players[3])).to.eq(0n);
      expect(await vault.balanceOf(gameAddr)).to.eq(0n);
      await expect(game.cancelRoom(id)).to.be.revertedWithCustomError(game, "WrongPhase");
    });

    it("cannot cancel a dealt room", async function () {
      const id = await newRoom();
      await time.increase(30 * 60);
      await expect(game.cancelRoom(id)).to.be.revertedWithCustomError(game, "WrongPhase");
    });
  });
});
