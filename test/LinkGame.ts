import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { AaveLinkVault, ConfidentialLink6, ImposterGame, Link6, MockAavePool, MockLink } from "../types";

// The deployed real-yield game: stakes are LINK6 (Aave's 18-decimal test LINK in 6-decimal units),
// lent to Aave as LINK through AaveLinkVault. Aave is replaced here by MockAavePool with an 18-decimal asset,
// so these tests check the decimal conversion end to end, down to each player's decrypted payout.
const STAKE = 10_000_000n; // 10 LINK6
const WEI = 10n ** 12n; // LINK wei per LINK6 unit
const IMPOSTER_CARD = 255n;

describe("ImposterGame with AaveLinkVault (18-decimal LINK)", function () {
  let s: HardhatEthersSigner[];
  let players: HardhatEthersSigner[];
  let treasury: HardhatEthersSigner;
  let link: MockLink;
  let link6: Link6;
  let pool: MockAavePool;
  let aToken: string;
  let vault: AaveLinkVault;
  let cToken: ConfidentialLink6;
  let game: ImposterGame;
  let gameAddr: string;

  before(async function () {
    s = await ethers.getSigners();
    players = s.slice(1, 5);
    treasury = s[9];
  });

  beforeEach(async function () {
    if (!fhevm.isMock) this.skip();
    link = await (await ethers.getContractFactory("MockLink")).deploy();
    const faucet = await (await ethers.getContractFactory("MockAaveFaucet")).deploy();
    link6 = await (await ethers.getContractFactory("Link6")).deploy(await link.getAddress(), await faucet.getAddress());
    pool = await (await ethers.getContractFactory("MockAavePool")).deploy(await link.getAddress());
    aToken = await pool.aToken();
    vault = await (await ethers.getContractFactory("AaveLinkVault")).deploy(await link6.getAddress(), await pool.getAddress(), aToken);
    cToken = await (await ethers.getContractFactory("ConfidentialLink6")).deploy(await link6.getAddress());
    game = await (await ethers.getContractFactory("ImposterGame")).deploy(await link6.getAddress(), await vault.getAddress(), await cToken.getAddress(), treasury.address);
    gameAddr = await game.getAddress();
    for (const p of players) {
      await link6.connect(p).faucet();
      await link6.connect(p).approve(gameAddr, ethers.MaxUint256);
    }
    await link.mint(s[0].address, 10n ** 24n);
    await link.approve(await pool.getAddress(), ethers.MaxUint256);
  });

  async function room(): Promise<bigint> {
    const id = await game.nextRoomId();
    await game.createRoom(STAKE);
    for (const p of players) await game.connect(p).joinRoom(id);
    return id;
  }

  async function imposterOf(id: bigint): Promise<number> {
    for (let i = 0; i < 4; i++) {
      const h = await game.connect(players[i]).getMyCard(id);
      if ((await fhevm.userDecryptEuint(FhevmType.euint8, h, gameAddr, players[i])) === IMPOSTER_CARD) return i;
    }
    throw new Error("no imposter");
  }

  async function voteAll(id: bigint, target: (i: number) => number) {
    for (let i = 0; i < 4; i++) await game.connect(players[i]).submitClue(id, `c${i}`);
    for (let i = 0; i < 4; i++) {
      const enc = await fhevm.createEncryptedInput(gameAddr, players[i].address).add8(target(i)).encrypt();
      await game.connect(players[i]).vote(id, enc.handles[0], enc.inputProof);
    }
    await game.requestReveal(id);
    return fhevm.publicDecrypt([...(await game.revealHandles(id))]);
  }

  async function cBal(p: HardhatEthersSigner): Promise<bigint> {
    const h = await cToken.confidentialBalanceOf(p.address);
    if (h === ethers.ZeroHash) return 0n;
    return fhevm.userDecryptEuint(FhevmType.euint64, h, await cToken.getAddress(), p);
  }

  it("faucet gives 1,000 LINK6, each fully backed by 1e12 wei of LINK", async function () {
    expect(await link6.decimals()).to.equal(6n);
    expect(await link6.balanceOf(players[0].address)).to.equal(1_000_000_000n);
    expect(await link.balanceOf(await link6.getAddress())).to.equal(4n * 1_000_000_000n * WEI);
  });

  it("lends every stake to Aave as 18-decimal LINK", async function () {
    await room();
    const a = await ethers.getContractAt("MockAToken", aToken);
    expect(await a.balanceOf(await vault.getAddress())).to.equal(STAKE * 4n * WEI);
    expect(await vault.totalAssets()).to.equal(STAKE * 4n);
    expect(await link6.balanceOf(await vault.getAddress())).to.equal(0n);
  });

  it("pays the exact interest split as encrypted cLINK; rounding dust stays in Aave", async function () {
    const id = await room();
    // 0.0003 LINK of interest plus half a LINK6 unit of dust that the 6-decimal view rounds away.
    await pool.accrue(await vault.getAddress(), 300n * WEI + WEI / 2n);
    expect(await vault.totalAssets()).to.equal(STAKE * 4n + 300n);
    const imp = await imposterOf(id);
    const res = await voteAll(id, (i) => (i === imp ? (imp + 1) % 4 : imp));
    await expect(game.finalizeReveal(id, res.abiEncodedClearValues, res.decryptionProof)).to.emit(game, "Settled");
    expect((await game.getRoom(id)).crewWon).to.equal(true);
    const yieldTotal = (await vault.totalAssets()) === 0n ? 300n : 299n; // ERC-4626 virtual offset
    for (let i = 0; i < 4; i++) expect(await cBal(players[i])).to.equal(STAKE + (i === imp ? 0n : yieldTotal / 3n));
  });

  it("the imposter alone takes the yield when the crew misses", async function () {
    const id = await room();
    await pool.accrue(await vault.getAddress(), 90n * WEI);
    const imp = await imposterOf(id);
    const res = await voteAll(id, (i) => (i === imp ? (imp + 1) % 4 : (imp + 1) % 4));
    await game.finalizeReveal(id, res.abiEncodedClearValues, res.decryptionProof);
    expect((await game.getRoom(id)).crewWon).to.equal(false);
    const total = (await vault.totalAssets()) === 0n ? 90n : 89n;
    for (let i = 0; i < 4; i++) expect(await cBal(players[i])).to.equal(STAKE + (i === imp ? total : 0n));
  });

  it("if Aave is short of cash, the reveal waits and can be retried with nothing lost", async function () {
    const id = await room();
    const imp = await imposterOf(id);
    const res = await voteAll(id, () => imp);
    await pool.setCashShort(true);
    await expect(game.finalizeReveal(id, res.abiEncodedClearValues, res.decryptionProof)).to.be.reverted;
    expect((await game.getRoom(id)).phase).to.equal(4n);
    await pool.setCashShort(false);
    await expect(game.finalizeReveal(id, res.abiEncodedClearValues, res.decryptionProof)).to.emit(game, "Settled");
    for (let i = 0; i < 4; i++) expect(await cBal(players[i])).to.equal(STAKE);
  });
});
