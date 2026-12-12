// Copies contract ABIs from Hardhat artifacts into the frontend. Run after `npx hardhat compile`.
import fs from "node:fs";
const out = "frontend/src/lib/abi";
fs.mkdirSync(out, { recursive: true });
for (const name of ["ImposterGame", "TestUSD", "MockYieldVault", "ConfidentialTestUSD", "ImposterParty", "ConfidentialFaucet"]) {
  const art = JSON.parse(fs.readFileSync(`artifacts/contracts/${name}.sol/${name}.json`, "utf8"));
  fs.writeFileSync(`${out}/${name}.json`, JSON.stringify(art.abi, null, 1) + "\n");
}
console.log("ABIs written to", out);
