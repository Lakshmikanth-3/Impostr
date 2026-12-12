import fs from "node:fs";
import { vars } from "hardhat/config";
import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

// Main game on Zama's official testnet confidential USDT (from Zama's Sepolia token registry):
// stakes are the registry's USDTMock, payouts are encrypted transfers of the official cUSDTMock (ERC-7984).
// Yield comes from MockYieldVault, a clearly labelled simulated rate.
// Run with: npx hardhat deploy --network sepolia --tags CUSDTGame
const USDT_MOCK = "0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0";
const CUSDT_MOCK = "0x4E7B06D78965594eB5EF5414c357ca21E1554491";
const RATE_PER_SECOND_WAD = 83_333_333_333_333n; // 0.5% of deposits per minute, testnet only
const VAULT_RESERVE = 1_000_000n * 10n ** 6n; // the most USDTMock mints in one call

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  if (hre.network.name !== "sepolia") throw new Error("The cUSDT game only deploys to Sepolia.");
  if (!vars.has("PRIVATE_KEY") && !vars.has("MNEMONIC")) throw new Error("Set PRIVATE_KEY (or MNEMONIC) first.");
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;
  console.log(`Deploying the official cUSDT game from ${deployer}`);

  const vault = await deploy("MockYieldVaultUSDT", { contract: "MockYieldVault", from: deployer, args: [USDT_MOCK, RATE_PER_SECOND_WAD], log: true });
  const game = await deploy("ImposterGameUSDT", { contract: "ImposterGame", from: deployer, args: [USDT_MOCK, vault.address, CUSDT_MOCK, deployer], log: true });

  if (vault.newlyDeployed) {
    // USDTMock's mint is public (Zama's test token), so the simulated-yield reserve is minted straight into the vault.
    const usdt = await hre.ethers.getContractAt(["function mint(address,uint256)"], USDT_MOCK);
    await (await usdt.mint(vault.address, VAULT_RESERVE)).wait();
    console.log("Funded the vault's yield reserve");
  }

  // Point the app's main game at it; other settings (Aave game, Supabase) are kept.
  const file = "frontend/.env.local";
  const main = ["VITE_GAME_ADDRESS", "VITE_TOKEN_ADDRESS", "VITE_VAULT_ADDRESS", "VITE_CTOKEN_ADDRESS", "VITE_DEPLOY_BLOCK", "VITE_TOKEN_SYMBOL"];
  const keep = (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "").split(/\r?\n/).filter((l) => l && !main.some((k) => l.startsWith(k + "=")));
  keep.push(
    `VITE_GAME_ADDRESS=${game.address}`,
    `VITE_TOKEN_ADDRESS=${USDT_MOCK}`,
    `VITE_VAULT_ADDRESS=${vault.address}`,
    `VITE_CTOKEN_ADDRESS=${CUSDT_MOCK}`,
    `VITE_DEPLOY_BLOCK=${game.receipt?.blockNumber ?? 0}`,
    `VITE_TOKEN_SYMBOL=USDT`,
  );
  fs.writeFileSync(file, keep.join("\n") + "\n");
  console.log("Pointed frontend/.env.local at the cUSDT game");
};
export default func;
func.tags = ["CUSDTGame"];
