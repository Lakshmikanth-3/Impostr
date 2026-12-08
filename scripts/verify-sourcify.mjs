// Verifies the Sepolia contracts on Sourcify (v2 API, no key needed): node scripts/verify-sourcify.mjs
import fs from "node:fs";
const API = "https://sourcify.dev/server";
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

for (const name of ["TestUSD", "MockYieldVault", "ConfidentialTestUSD", "ImposterGame"]) {
  const d = read(`deployments/sepolia/${name}.json`);
  const meta = JSON.parse(d.metadata);
  const [path, contract] = Object.entries(meta.settings.compilationTarget)[0];
  const res = await fetch(`${API}/v2/verify/11155111/${d.address}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      stdJsonInput: read(`deployments/sepolia/solcInputs/${d.solcInputHash}.json`),
      compilerVersion: meta.compiler.version,
      contractIdentifier: `${path}:${contract}`,
      creationTransactionHash: d.transactionHash,
    }),
  });
  const job = await res.json();
  if (!job.verificationId) { console.log(name, res.status, job.customCode ?? "", job.message ?? ""); continue; }
  for (let i = 0; i < 30; i++) {
    await wait(4000);
    const s = await (await fetch(`${API}/v2/verify/${job.verificationId}`)).json();
    if (s.isJobCompleted) { console.log(name, d.address, s.contract?.match ?? s.error?.message ?? "failed"); break; }
  }
}
