import fs from "node:fs";
import { vars } from "hardhat/config";
import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

// Real-yield game: the same ImposterGame contract, with stakes lent to Aave V3 on Sepolia.
// Run with: npx hardhat deploy --network sepolia --tags AaveGame
// Aave's Sepolia USDC, USDT and DAI are over their supply caps, so the stakes are Aave's test LINK,
// used through Link6 (6-decimal units) because ImposterGame pays in encrypted 64-bit 6-decimal amounts.
// Addresses from Aave's Sepolia address book (V3 Pool, test LINK, its aToken and the faucet).
const AAVE_POOL = "0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951";
const AAVE_LINK = "0xf8Fb3713D459D7C1018BD0A49D19b4C44290EBE5";
const AAVE_ALINK = "0x3FfAf50D4F4E96eB78f2407c090b72e86eCaed24";
const AAVE_FAUCET = "0xC959483DBa39aa9E78757139af0e9a2EDEb3f42D";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  if (hre.network.name !== "sepolia") throw new Error("The Aave game only deploys to Sepolia.");
  if (!vars.has("PRIVATE_KEY") && !vars.has("MNEMONIC")) throw new Error("Set PRIVATE_KEY (or MNEMONIC) first.");
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;
  console.log(`Deploying the Aave real-yield game from ${deployer}`);

  const link6 = await deploy("Link6", { from: deployer, args: [AAVE_LINK, AAVE_FAUCET], log: true });
  const vault = await deploy("AaveLinkVault", { from: deployer, args: [link6.address, AAVE_POOL, AAVE_ALINK], log: true });
  const cToken = await deploy("ConfidentialLink6", { from: deployer, args: [link6.address], log: true });
  const game = await deploy("ImposterGameLink", {
    contract: "ImposterGame",
    from: deployer,
    args: [link6.address, vault.address, cToken.address, deployer],
    log: true,
  });

  // Add the Aave game's addresses to frontend/.env.local without touching the tUSD game's.
  const file = "frontend/.env.local";
  const keep = (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "").split(/\r?\n/).filter((l) => l && !l.startsWith("VITE_AAVE_"));
  keep.push(
    `VITE_AAVE_GAME_ADDRESS=${game.address}`,
    `VITE_AAVE_TOKEN_ADDRESS=${link6.address}`,
    `VITE_AAVE_VAULT_ADDRESS=${vault.address}`,
    `VITE_AAVE_CTOKEN_ADDRESS=${cToken.address}`,
    `VITE_AAVE_DEPLOY_BLOCK=${game.receipt?.blockNumber ?? 0}`,
  );
  fs.writeFileSync(file, keep.join("\n") + "\n");
  console.log("Added Aave game addresses to frontend/.env.local");
};
export default func;
func.tags = ["AaveGame"];
