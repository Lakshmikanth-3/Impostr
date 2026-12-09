import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { AaveYieldVault, ConfidentialAaveUSDC, ImposterGame, MockAavePool, TestUSD } from "../types";

// The real-yield game: the same ImposterGame contract, but stakes are lent to Aave V3
// through AaveYieldVault. Aave is replaced here by MockAavePool.
const STAKE = 10_000_000n; // 10 USDC
const IMPOSTER_CARD = 255n;

describe("ImposterGame with AaveYieldVault", function () {
  let s: HardhatEthersSigner[];
  let players: HardhatEthersSigner[];
  let treasury: HardhatEthersSigner;
  let usdc: TestUSD;
  let pool: MockAavePool;
  let aToken: string;
  let vault: AaveYieldVault;
  let cToken: ConfidentialAaveUSDC;
  let game: ImposterGame;
  let gameAddr: string;

  before(async function () {
    s = await ethers.getSigners();
    players = s.slice(1, 5);
    treasury = s[9];
  });

  beforeEach(async function () {
    if (!fhevm.isMock) this.skip();
    usdc = await (await ethers.getContractFactory("TestUSD")).deploy(); // stands in for Aave's test USDC
    pool = await (await ethers.getContractFactory("MockAavePool")).deploy(await usdc.getAddress());
    aToken = await pool.aToken();
    vault = await (await ethers.getContractFactory("AaveYieldVault")).deploy(await usdc.getAddress(), await pool.getAddress(), aToken);
    cToken = await (await ethers.getContractFactory("ConfidentialAaveUSDC")).deploy(await usdc.getAddress());
    game = await (await ethers.getContractFactory("ImposterGame")).deploy(await usdc.getAddress(), await vault.getAddress(), await cToken.getAddress(), treasury.address);
    gameAddr = await game.getAddress();
    for (const p of players) {
      await usdc.connect(p).faucet();
      await usdc.connect(p).approve(gameAddr, ethers.MaxUint256);
    }
    await usdc.mint(s[0].address, 1_000_000_000n);
    await usdc.approve(await pool.getAddress(), ethers.MaxUint256);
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

  it("lends every stake to Aave and tracks it through the aToken balance", async function () {
    await room();
    const a = await ethers.getContractAt("MockAToken", aToken);
    expect(await a.balanceOf(await vault.getAddress())).to.equal(STAKE * 4n);
    expect(await vault.totalAssets()).to.equal(STAKE * 4n);
    expect(await usdc.balanceOf(await vault.getAddress())).to.equal(0n);
  });

  it("pays Aave interest to the crew as encrypted cUSDC; everyone gets the stake back", async function () {
    const id = await room();
    await pool.accrue(await vault.getAddress(), 300n); // 0.0003 USDC of interest, like a short testnet round
    const imp = await imposterOf(id);
    const res = await voteAll(id, (i) => (i === imp ? (imp + 1) % 4 : imp));
    await expect(game.finalizeReveal(id, res.abiEncodedClearValues, res.decryptionProof)).to.emit(game, "Settled");
    const r = await game.getRoom(id);
    expect(r.crewWon).to.equal(true);
    // OpenZeppelin's ERC4626 virtual offset can keep 1 unit in the vault, so total yield is 299 or 300.
    const yieldTotal = (await vault.totalAssets()) === 0n ? 300n : 299n;
    for (let i = 0; i < 4; i++) {
      const expected = STAKE + (i === imp ? 0n : yieldTotal / 3n);
      expect(await cBal(players[i])).to.equal(expected);
    }
  });

  it("if Aave is short of cash, the reveal waits and can be retried with nothing lost", async function () {
    const id = await room();
    await pool.accrue(await vault.getAddress(), 30n);
    const imp = await imposterOf(id);
    const res = await voteAll(id, () => imp);
    await pool.setCashShort(true);
    await expect(game.finalizeReveal(id, res.abiEncodedClearValues, res.decryptionProof)).to.be.reverted;
    expect((await game.getRoom(id)).phase).to.equal(4n); // still Revealing
    await pool.setCashShort(false);
    await expect(game.finalizeReveal(id, res.abiEncodedClearValues, res.decryptionProof)).to.emit(game, "Settled");
    for (let i = 0; i < 4; i++) expect(await cBal(players[i])).to.be.gte(STAKE);
  });
});
