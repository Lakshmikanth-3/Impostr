import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { ethers } from "hardhat";
import { MockYieldVault, TestUSD } from "../types";

const RATE = 83_333_333_333_333n; // 0.5% per minute, as deployed
const STAKE = 5_000_000n;
const RESERVE = 100_000_000_000n;
const DAY = 86_400;

describe("MockYieldVault over many games", function () {
  let player: HardhatEthersSigner;
  let quitter: HardhatEthersSigner;
  let token: TestUSD;
  let vault: MockYieldVault;

  beforeEach(async function () {
    [player, quitter] = await ethers.getSigners();
    token = await (await ethers.getContractFactory("TestUSD")).deploy();
    vault = await (await ethers.getContractFactory("MockYieldVault")).deploy(await token.getAddress(), RATE);
    await token.mint(await vault.getAddress(), RESERVE);
    for (const p of [player, quitter]) {
      await token.mint(p.address, 1_000_000_000n);
      await token.connect(p).approve(await vault.getAddress(), ethers.MaxUint256);
    }
  });

  /** Four stakes in, ten minutes of play, everything out. Returns the yield (negative if stakes were lost). */
  async function playGame(): Promise<bigint> {
    const before = await token.balanceOf(player.address);
    const held = await vault.balanceOf(player.address);
    for (let i = 0; i < 4; i++) await vault.deposit(STAKE, player.address);
    await time.increase(600);
    await vault.redeem((await vault.balanceOf(player.address)) - held, player.address, player.address);
    return (await token.balanceOf(player.address)) - before;
  }

  it("an empty vault owes nothing, however long it sits idle", async function () {
    await playGame();
    expect(await vault.totalSupply()).to.eq(0n);
    await time.increase(30 * DAY);
    await vault.poke();
    expect(await vault.totalAssets()).to.eq(0n);
  });

  it("a game a day for 20 days: stakes always come back with the same yield", async function () {
    const first = await playGame();
    expect(first).to.be.closeTo(1_000_000n, 10_000n); // 5% of 20 tokens
    for (let day = 1; day < 20; day++) {
      await time.increase(DAY);
      expect(await playGame(), `day ${day}`).to.be.closeTo(first, 10_000n);
    }
  });

  it("a room nobody finishes does not drain the reserve or the yield of later games", async function () {
    await vault.connect(quitter).deposit(STAKE, quitter.address);
    for (let day = 0; day < 14; day++) {
      await time.increase(DAY);
      await vault.poke(); // anyone can call it; it must not extend the accrual
      expect(await playGame(), `day ${day}`).to.be.closeTo(1_000_000n, 10_000n);
    }
    expect(await vault.totalAssets()).to.be.lt(RESERVE / 10n);
  });

  it("two busy weeks next to an abandoned 100-token room: every game still earns", async function () {
    await token.mint(await vault.getAddress(), 900_000_000_000n); // 1M reserve, as the deploy script funds it
    await vault.connect(quitter).deposit(100_000_000n, quitter.address);
    for (let game = 0; game < 70; game++) {
      await time.increase(17_000); // about five games a day
      expect(await playGame(), `game ${game}`).to.be.closeTo(1_000_000n, 10_000n);
    }
  });
});
