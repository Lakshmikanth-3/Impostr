import fs from "node:fs";
import { vars } from "hardhat/config";
import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

// Real-yield game: the same ImposterGame contract, with stakes lent to Aave V3 on Sepolia.
// Run with: npx hardhat deploy --network sepolia --tags AaveGame
// Addresses from Aave's Sepolia address book (V3 Pool, test USDC and its aToken).
const AAVE_POOL = "0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951";
const AAVE_USDC = "0x94a9D9AC8a22534E3FaCa9F4e7F2E2cf85d5E4C8";
const AAVE_AUSDC = "0x16dA4541aD1807f4443d92D26044C1147406EB80";
const AAVE_FAUCET = "0xC959483DBa39aa9E78757139af0e9a2EDEb3f42D";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  if (hre.network.name !== "sepolia") throw new Error("The Aave game only deploys to Sepolia.");
  if (!vars.has("PRIVATE_KEY") && !vars.has("MNEMONIC")) throw new Error("Set PRIVATE_KEY (or MNEMONIC) first.");
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;
  console.log(`Deploying the Aave real-yield game from ${deployer}`);

  const vault = await deploy("AaveYieldVault", { from: deployer, args: [AAVE_USDC, AAVE_POOL, AAVE_AUSDC], log: true });
  const cToken = await deploy("ConfidentialAaveUSDC", { from: deployer, args: [AAVE_USDC], log: true });
  const game = await deploy("ImposterGameAave", {
    contract: "ImposterGame",
    from: deployer,
    args: [AAVE_USDC, vault.address, cToken.address, deployer],
    log: true,
  });

  // Add the Aave game's addresses to frontend/.env.local without touching the tUSD game's.
  const file = "frontend/.env.local";
  const keep = (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "").split(/\r?\n/).filter((l) => l && !l.startsWith("VITE_AAVE_"));
  keep.push(
    `VITE_AAVE_GAME_ADDRESS=${game.address}`,
    `VITE_AAVE_TOKEN_ADDRESS=${AAVE_USDC}`,
    `VITE_AAVE_VAULT_ADDRESS=${vault.address}`,
    `VITE_AAVE_CTOKEN_ADDRESS=${cToken.address}`,
    `VITE_AAVE_FAUCET_ADDRESS=${AAVE_FAUCET}`,
    `VITE_AAVE_DEPLOY_BLOCK=${game.receipt?.blockNumber ?? 0}`,
  );
  fs.writeFileSync(file, keep.join("\n") + "\n");
  console.log("Added Aave game addresses to frontend/.env.local");
};
export default func;
func.tags = ["AaveGame"];
