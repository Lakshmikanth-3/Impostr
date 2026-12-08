import "@fhevm/hardhat-plugin";
import "@nomicfoundation/hardhat-chai-matchers";
import "@nomicfoundation/hardhat-ethers";
import "@nomicfoundation/hardhat-verify";
import "@typechain/hardhat";
import "hardhat-deploy";
import type { HardhatUserConfig } from "hardhat/config";
import { vars } from "hardhat/config";

// Run `npx hardhat vars set MNEMONIC`, `INFURA_API_KEY`, `ETHERSCAN_API_KEY` before deploying to Sepolia.
const MNEMONIC = vars.get("MNEMONIC", "test test test test test test test test test test test junk");
// RPC: SEPOLIA_RPC_URL if set, else Infura if INFURA_API_KEY is set, else a public Sepolia RPC.
const SEPOLIA_RPC_URL = vars.has("SEPOLIA_RPC_URL")
  ? vars.get("SEPOLIA_RPC_URL")
  : vars.has("INFURA_API_KEY")
    ? `https://sepolia.infura.io/v3/${vars.get("INFURA_API_KEY")}`
    : "https://ethereum-sepolia-rpc.publicnode.com";

const config: HardhatUserConfig = {
  defaultNetwork: "hardhat",
  namedAccounts: { deployer: 0 },
  etherscan: { apiKey: { sepolia: vars.get("ETHERSCAN_API_KEY", "") } },
  networks: {
    hardhat: { accounts: { mnemonic: MNEMONIC }, chainId: 31337 },
    sepolia: {
      // PRIVATE_KEY (one testnet-only key) wins over MNEMONIC when both are set.
      accounts: vars.has("PRIVATE_KEY")
        ? [vars.get("PRIVATE_KEY").trim().replace(/^(0x)?/, "0x")]
        : { mnemonic: MNEMONIC, path: "m/44'/60'/0'/0/", count: 10 },
      chainId: 11155111,
      url: SEPOLIA_RPC_URL,
    },
  },
  solidity: {
    version: "0.8.27",
    settings: {
      metadata: { bytecodeHash: "none" },
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "cancun",
    },
  },
  typechain: { outDir: "types", target: "ethers-v6" },
};

export default config;
