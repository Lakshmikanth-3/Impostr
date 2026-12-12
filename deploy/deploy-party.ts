import fs from "node:fs";
import { vars } from "hardhat/config";
import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

// The party game (4-10 players). Stakes and payouts are both Zama's official testnet cUSDT (ERC-7984).
// Also deploys a one-click cUSDT faucet and fills the game's simulated-yield reserve.
// Run with: npx hardhat deploy --network sepolia --tags PartyGame
const USDT_MOCK = "0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0";
const RATE_PER_SECOND_WAD = 83_333_333_333_333n; // 0.5% of the stakes per minute, testnet only
const RESERVE = 1_000_000n * 10n ** 6n; // the most USDTMock mints in one call
const CUSDT_MOCK = "0x4E7B06D78965594eB5EF5414c357ca21E1554491";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  if (hre.network.name !== "sepolia") throw new Error("The party game only deploys to Sepolia.");
  if (!vars.has("PRIVATE_KEY") && !vars.has("MNEMONIC")) throw new Error("Set PRIVATE_KEY (or MNEMONIC) first.");
  const { deployer } = await hre.getNamedAccounts();
  // Pay what the network charges now (Sepolia's base fee is often tiny) instead of a high default cap.
  const base = (await hre.ethers.provider.getBlock("latest"))?.baseFeePerGas ?? 1_000_000_000n;
  const tip = 1_000_000n; // 0.001 gwei
  const fees = { maxPriorityFeePerGas: tip.toString(), maxFeePerGas: (base * 3n + tip).toString() };
  const faucet = await hre.deployments.deploy("ConfidentialFaucet", { from: deployer, ...fees, args: [CUSDT_MOCK], log: true });
  const game = await hre.deployments.deploy("ImposterParty", { from: deployer, ...fees, args: [CUSDT_MOCK, RATE_PER_SECOND_WAD.toString()], log: true });

  const party = await hre.ethers.getContractAt("ImposterParty", game.address);
  if ((await party.yieldReserve()) === 0n) {
    const usdt = await hre.ethers.getContractAt("MockOpenUSDT", USDT_MOCK);
    await (await usdt.mint(deployer, RESERVE, fees)).wait();
    await (await usdt.approve(game.address, RESERVE, fees)).wait();
    await (await party.fundReserve(RESERVE, fees)).wait();
    console.log("Funded the yield reserve:", await party.yieldReserve());
  }
  const file = "frontend/.env.local";
  const keep = (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "").split(/\r?\n/).filter((l) => l && !/^VITE_(PARTY_|FAUCET_)/.test(l));
  keep.push(`VITE_PARTY_GAME_ADDRESS=${game.address}`, `VITE_PARTY_DEPLOY_BLOCK=${game.receipt?.blockNumber ?? 0}`, `VITE_FAUCET_ADDRESS=${faucet.address}`);
  fs.writeFileSync(file, keep.join("\n") + "\n");
  console.log("Added the party game to frontend/.env.local");
};
export default func;
func.tags = ["PartyGame"];
