import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

// 0.5% of deposits per minute: an accelerated testnet-only rate so a 5-minute round shows visible yield.
const RATE_PER_SECOND_WAD = 83_333_333_333_333n;
const VAULT_RESERVE = 100_000n * 10n ** 6n;

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy, execute } = hre.deployments;

  const token = await deploy("TestUSD", { from: deployer, log: true });
  const vault = await deploy("MockYieldVault", {
    from: deployer,
    args: [token.address, RATE_PER_SECOND_WAD],
    log: true,
  });
  const cToken = await deploy("ConfidentialTestUSD", { from: deployer, args: [token.address], log: true });
  await deploy("ImposterGame", {
    from: deployer,
    args: [token.address, vault.address, cToken.address, deployer],
    log: true,
  });

  if (vault.newlyDeployed) {
    await execute("TestUSD", { from: deployer, log: true }, "mint", vault.address, VAULT_RESERVE);
  }
};
export default func;
func.tags = ["ImposterGame"];
