// Full 4-player round on real Sepolia with the real Zama relayer and KMS.
//   npm run e2e -- --check   free: only encrypts one input through the relayer
//   npm run e2e              plays a round (spends test gas from your PRIVATE_KEY wallet)
//   npm run e2e -- --cusdt   plays it in the main game on Zama's official cUSDT
//   npm run e2e -- --aave    plays it in the real-yield game, with stakes lent to Aave V3
// Player 1 is your deployer wallet; players 2-4 are throwaway test wallets it tops up with
// a little Sepolia ETH. Their keys are kept in .e2e-wallets.json (git-ignored).
import fs from "node:fs";
import { execSync } from "node:child_process";
import { Contract, JsonRpcProvider, Wallet, formatEther, parseEther, parseUnits, formatUnits } from "ethers";
import { MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { createConfig } from "@zama-fhe/sdk/ethers";
import { node } from "@zama-fhe/sdk/node";
import { sepolia } from "@zama-fhe/sdk/chains";

const here = new URL("..", import.meta.url);
const dep = (name) => JSON.parse(fs.readFileSync(new URL(`../deployments/sepolia/${name}.json`, here), "utf8"));
const RPC = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
const provider = new JsonRpcProvider(RPC, 11155111, { staticNetwork: true });
const AAVE = process.argv.includes("--aave");
// --cusdt: the main game, on Zama's official registry USDTMock and confidential cUSDTMock.
const CUSDT = process.argv.includes("--cusdt");
const ERC20 = ["function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function mint(address,uint256)"];
const G = dep(AAVE ? "ImposterGameLink" : CUSDT ? "ImposterGameUSDT" : "ImposterGame");
const T = AAVE ? dep("Link6") : CUSDT ? { address: "0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0", abi: ERC20 } : dep("TestUSD");
const C = AAVE ? dep("ConfidentialLink6") : CUSDT ? { address: "0x4E7B06D78965594eB5EF5414c357ca21E1554491", abi: dep("ConfidentialTestUSD").abi } : dep("ConfidentialTestUSD");
const CSYM = AAVE ? "cLINK" : CUSDT ? "cUSDT" : "ctUSD";

const chain = { ...sepolia, network: RPC };
const zama = (signer) => {
  const storage = new MemoryStorage();
  return new ZamaSDK(createConfig({ chains: [chain], signer, relayers: { [chain.id]: node() }, storage, permitStorage: storage, telemetry: "off" }));
};
const encryptSeat = (sdk, user, seat) =>
  sdk.encrypt({ values: [{ type: "euint8", value: BigInt(seat) }], contractAddress: G.address, userAddress: user });

async function retry(label, fn, tries = 8) {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= tries) throw e;
      console.log(`  ${label}: not ready yet (${e.shortMessage ?? e.message}). Retrying…`);
      await new Promise((r) => setTimeout(r, 8000));
    }
  }
}

if (process.argv.includes("--check")) {
  const w = Wallet.createRandom(provider);
  const enc = await encryptSeat(zama(w), w.address, 1);
  console.log("Relayer OK: encrypted input created, proof bytes:", (enc.inputProof.length - 2) / 2);
  process.exit(0);
}

const key = process.env.PRIVATE_KEY ?? execSync("npx hardhat vars get PRIVATE_KEY", { cwd: new URL("..", here) }).toString().trim();
const funder = new Wallet(key.replace(/^(0x)?/, "0x"), provider);
const store = new URL(".e2e-wallets.json", here);
const keys = fs.existsSync(store) ? JSON.parse(fs.readFileSync(store, "utf8")) : [0, 1, 2].map(() => Wallet.createRandom().privateKey);
fs.writeFileSync(store, JSON.stringify(keys));
const players = [funder, ...keys.map((k) => new Wallet(k, provider))];

const tx = async (label, p) => {
  const sent = await p;
  const r = await sent.wait();
  console.log(`  ${label}: ${sent.hash} (gas ${r.gasUsed})`);
  return r;
};

console.log("Funder", funder.address, formatEther(await provider.getBalance(funder.address)), "ETH");
for (const p of players.slice(1)) {
  if ((await provider.getBalance(p.address)) < parseEther("0.004")) await tx(`fund ${p.address}`, funder.sendTransaction({ to: p.address, value: parseEther("0.008") }));
}

// Add 50% to gas estimates: interest accrues between estimate and mining. Unused gas is not charged.
const call = async (c, fn, ...args) => c[fn](...args, { gasLimit: ((await c[fn].estimateGas(...args)) * 3n) / 2n });

const stake = parseUnits("5", 6);
const game = (w) => new Contract(G.address, G.abi, w);
const token = (w) => new Contract(T.address, T.abi, w);

console.log("1. Tokens and approvals");
for (const [i, p] of players.entries()) {
  if ((await token(p).balanceOf(p.address)) < stake)
    await tx(`P${i + 1} faucet`, CUSDT ? call(token(p), "mint", p.address, parseUnits("100", 6)) : call(token(p), "faucet"));
  const cur = await token(p).allowance(p.address, G.address);
  if (cur >= stake) continue;
  if (cur > 0n) await tx(`P${i + 1} reset approval`, call(token(p), "approve", G.address, 0n)); // USDT-style token
  await tx(`P${i + 1} approve`, call(token(p), "approve", G.address, stake));
}

console.log("2. Create and join");
const created = await tx("createRoom", call(game(funder), "createRoom", stake));
const id = created.logs.map((l) => { try { return game(funder).interface.parseLog(l); } catch { return null; } }).find((e) => e?.name === "RoomCreated").args.roomId;
console.log("  room", id.toString());
for (const [i, p] of players.entries()) await tx(`P${i + 1} join`, call(game(p), "joinRoom", id));

console.log("3. Each player decrypts only their own card");
const sdks = players.map(zama);
const cards = [];
for (const [i, p] of players.entries()) {
  const handle = await game(p).getMyCard(id);
  const out = await retry(`P${i + 1} card`, () => sdks[i].decryption.decryptValues([{ encryptedValue: handle, contractAddress: G.address }]));
  cards.push(Number(out[handle]));
}
const imp = cards.indexOf(255);
if (imp < 0 || cards.filter((c) => c === 255).length !== 1) throw new Error("Expected exactly one imposter, got " + cards);
console.log("  cards OK: one imposter, three matching words:", new Set(cards.filter((c) => c !== 255)).size === 1);

console.log("4. Clues");
for (const [i, p] of players.entries()) await tx(`P${i + 1} clue`, call(game(p), "submitClue", id, `clue${i + 1}`));

console.log("5. Encrypted votes (crew votes for the imposter)");
for (const [i, p] of players.entries()) {
  const enc = await retry(`P${i + 1} encrypt`, () => encryptSeat(sdks[i], p.address, i === imp ? (imp + 1) % 4 : imp));
  await tx(`P${i + 1} vote`, call(game(p), "vote", id, enc.encryptedValues[0], enc.inputProof));
}

console.log("6. Reveal with KMS proof");
await tx("requestReveal", call(game(funder), "requestReveal", id));
const handles = [...(await game(funder).revealHandles(id))];
const res = await retry("public decrypt", () => sdks[0].decryption.decryptPublicValues(handles));
const done = await tx("finalizeReveal", call(game(funder), "finalizeReveal", id, res.abiEncodedClearValues, res.decryptionProof));
const room = await game(funder).getRoom(id);
console.log("  imposter seat", Number(room.revealedImposter), "| votes", [...room.revealedVotes].map(Number).join("-"), "| crew won:", room.crewWon);

const settled = done.logs.map((l) => { try { return game(funder).interface.parseLog(l); } catch { return null; } }).find((e) => e?.name === "Settled");
if (settled) console.log("  Settled event:", Object.entries(settled.args.toObject()).map(([k, v]) => `${k}=${v}`).join(" "));
console.log(`7. Private ${CSYM} balances (all rounds so far)`);
const cToken = new Contract(C.address, C.abi, provider);
for (const [i, p] of players.entries()) {
  const h = await cToken.confidentialBalanceOf(p.address);
  const out = await retry(`P${i + 1} balance`, () => sdks[i].decryption.decryptValues([{ encryptedValue: h, contractAddress: C.address }]));
  console.log(`  P${i + 1}: ${formatUnits(out[h], 6)} ${CSYM}`);
}
console.log(`\nPASS. Room ${id}, settlement tx: https://sepolia.etherscan.io/tx/${done.hash}`);
process.exit(0);
