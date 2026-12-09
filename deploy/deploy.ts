import { DeployFunction } from "hardhat-deploy/types";
import { vars } from "hardhat/config";
import { HardhatRuntimeEnvironment } from "hardhat/types";
import fs from "node:fs";

// 0.5% of deposits per minute: an accelerated testnet-only rate so a 5-minute round shows visible yield.
const RATE_PER_SECOND_WAD = 83_333_333_333_333n;
const VAULT_RESERVE = 100_000n * 10n ** 6n;

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  if (hre.network.name !== "hardhat" && !vars.has("MNEMONIC") && !vars.has("PRIVATE_KEY")) {
    throw new Error("Set your deployer wallet first: npx hardhat vars set PRIVATE_KEY (or MNEMONIC). Use a testnet-only wallet with Sepolia ETH.");
  }
  const { deployer } = await hre.getNamedAccounts();
  console.log(`Deploying from ${deployer} on ${hre.network.name}`);
  const { deploy, execute } = hre.deployments;

  const token = await deploy("TestUSD", { from: deployer, log: true });
  const vault = await deploy("MockYieldVault", {
    from: deployer,
    args: [token.address, RATE_PER_SECOND_WAD],
    log: true,
  });
  const cToken = await deploy("ConfidentialTestUSD", { from: deployer, args: [token.address], log: true });
  const game = await deploy("ImposterGame", {
    from: deployer,
    args: [token.address, vault.address, cToken.address, deployer],
    log: true,
  });

  if (vault.newlyDeployed) {
    await execute("TestUSD", { from: deployer, log: true }, "mint", vault.address, VAULT_RESERVE);
  }

  // Hand the addresses to the frontend (frontend/.env.local is git-ignored).
  if (hre.network.name !== "hardhat") {
    const block = game.receipt?.blockNumber ?? 0;
    const lines = [
      `VITE_GAME_ADDRESS=${game.address}`,
      `VITE_TOKEN_ADDRESS=${token.address}`,
      `VITE_VAULT_ADDRESS=${vault.address}`,
      `VITE_CTOKEN_ADDRESS=${cToken.address}`,
      `VITE_DEPLOY_BLOCK=${block}`,
    ];
    fs.writeFileSync("frontend/.env.local", lines.join("\n") + "\n");
    console.log("Wrote contract addresses to frontend/.env.local");
  }
};
export default func;
func.tags = ["ImposterGame"];
// The tUSD game. `npm run deploy:sepolia` runs only this one; the Aave game has its own tag.
