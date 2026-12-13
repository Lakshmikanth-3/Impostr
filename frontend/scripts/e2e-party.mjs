// Full party game (4-10 players) on real Sepolia with the real Zama relayer and KMS.
//   npm run e2e:party            10 players (default)
//   npm run e2e:party -- 6       any size from 4 to 10
//   npm run e2e:party -- 10 --room 1   continue an unfinished room
// Player 1 is your PRIVATE_KEY wallet; the others are throwaway test wallets it tops up with a little
// Sepolia ETH. Their keys are kept in .e2e-party-wallets.json (git-ignored) and reused by `npm run bots -- <room> --party`.
// The script plays the real game flow: 2 clue rounds, then votes. In the first vote everyone wrongly
// votes out a crew member; after that the crew votes for the imposters until all are caught.
import fs from "node:fs";
import { execSync } from "node:child_process";
import { Contract, JsonRpcProvider, Wallet, formatEther, parseEther, parseUnits, formatUnits } from "ethers";
import { MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { createConfig } from "@zama-fhe/sdk/ethers";
import { node } from "@zama-fhe/sdk/node";
import { sepolia } from "@zama-fhe/sdk/chains";

const RESUME = process.argv.includes("--room") ? BigInt(process.argv[process.argv.indexOf("--room") + 1]) : null; // continue an existing room
const N = Number(process.argv.slice(2).find((a, i, all) => /^\d+$/.test(a) && all[i - 1] !== "--room") ?? 10);
if (N < 4 || N > 10) { console.log("Players must be 4-10"); process.exit(1); }
const here = new URL("..", import.meta.url);
const dep = (name) => JSON.parse(fs.readFileSync(new URL(`../deployments/sepolia/${name}.json`, here), "utf8"));
const RPC = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
const provider = new JsonRpcProvider(RPC, 11155111, { staticNetwork: true });
const G = dep("ImposterParty");
const F = dep("ConfidentialFaucet");
const CUSDT = "0x4E7B06D78965594eB5EF5414c357ca21E1554491";
const CT = ["function confidentialBalanceOf(address) view returns (bytes32)", "function isOperator(address,address) view returns (bool)", "function setOperator(address,uint48)"];
const IMPOSTER_CARD = 255n, NONE = 255;
const PHASE = ["None", "Lobby", "Clues", "Voting", "Tallying", "RoleReveal", "FinalReveal", "Settled", "Cancelled"];

const chain = { ...sepolia, network: RPC };
const zama = (signer) => {
  const storage = new MemoryStorage();
  return new ZamaSDK(createConfig({ chains: [chain], signer, relayers: { [chain.id]: node() }, storage, permitStorage: storage, telemetry: "off" }));
};
async function retry(label, fn, tries = 10) {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= tries) throw e;
      console.log(`  ${label}: not ready yet (${(e.shortMessage ?? e.message).slice(0, 80)}). Retrying…`);
      await new Promise((r) => setTimeout(r, 8000));
    }
  }
}

const key = process.env.PRIVATE_KEY ?? execSync("npx hardhat vars get PRIVATE_KEY", { cwd: new URL("..", here) }).toString().trim();
const funder = new Wallet(key.replace(/^(0x)?/, "0x"), provider);
const store = new URL(".e2e-party-wallets.json", here);
const keys = fs.existsSync(store) ? JSON.parse(fs.readFileSync(store, "utf8")) : [];
while (keys.length < 9) keys.push(Wallet.createRandom().privateKey);
fs.writeFileSync(store, JSON.stringify(keys));
const players = [funder, ...keys.slice(0, N - 1).map((k) => new Wallet(k, provider))];

const tx = async (label, p) => {
  const sent = await p;
  const r = await sent.wait();
  console.log(`  ${label}: ${sent.hash} (gas ${r.gasUsed})`);
  return r;
};
// Explicit fees: the RPC's suggestion can fall below Sepolia's base fee when it ticks up, leaving a tx stuck.
const TIP = 10_000_000n; // 0.01 gwei
const fees = async () => { const base = (await provider.getBlock("latest")).baseFeePerGas ?? 1_000_000_000n; return { maxPriorityFeePerGas: TIP, maxFeePerGas: base * 3n + TIP }; };
const call = async (c, fn, ...args) => c[fn](...args, { gasLimit: ((await c[fn].estimateGas(...args)) * 3n) / 2n, ...(await fees()) });
const game = (w) => new Contract(G.address, G.abi, w);
const cusdt = (w) => new Contract(CUSDT, CT, w);
const stake = parseUnits("5", 6);

console.log(`Party game with ${N} players. Funder ${funder.address}: ${formatEther(await provider.getBalance(funder.address))} ETH`);
let id = RESUME;
if (id === null) {
  console.log("1. Gas, cUSDT and permissions");
  for (const p of players.slice(1))
    if ((await provider.getBalance(p.address)) < parseEther("0.0002")) await tx(`fund ${p.address.slice(0, 8)}`, funder.sendTransaction({ to: p.address, value: parseEther("0.0004"), ...(await fees()) }));
  for (const [i, p] of players.entries()) {
    // An empty balance is a zero handle. Stakes always come back, so a filled one stays filled.
    if (/^0x0+$/.test(await cusdt(p).confidentialBalanceOf(p.address))) await tx(`P${i + 1} cUSDT faucet`, call(new Contract(F.address, F.abi, p), "claim", p.address));
    if (!(await cusdt(p).isOperator(p.address, G.address))) await tx(`P${i + 1} allow the game to move cUSDT`, call(cusdt(p), "setOperator", G.address, Math.floor(Date.now() / 1000) + 30 * 86400));
  }

  console.log("2. Create a room for", N, "and join");
  const created = await tx("createRoom", call(game(funder), "createRoom", stake, N));
  id = created.logs.map((l) => { try { return game(funder).interface.parseLog(l); } catch { return null; } }).find((e) => e?.name === "RoomCreated").args.roomId;
  for (const [i, p] of players.entries()) await tx(`P${i + 1} join`, call(game(p), "joinRoom", id));
} else console.log(`Resuming room ${id}`);
let room = await game(funder).getRoom(id);
console.log(`  dealt: ${room.numImposters} imposter(s), up to ${room.maxVoteRounds} vote rounds`);

console.log("3. Each player decrypts only their own card");
const sdks = players.map(zama);
const cards = [];
for (const [i, p] of players.entries()) {
  const handle = await game(p).getMyCard(id);
  const out = await retry(`P${i + 1} card`, () => sdks[i].decryption.decryptValues([{ encryptedValue: handle, contractAddress: G.address }]));
  cards.push(BigInt(out[handle]));
}
const imps = cards.map((c, i) => (c === IMPOSTER_CARD ? i : -1)).filter((i) => i >= 0);
const crew = cards.map((_, i) => i).filter((i) => !imps.includes(i));
console.log(`  imposters at seats ${imps.join(", ")}; the crew's word index is ${cards[crew[0]]}`);
if (imps.length !== Number(room.numImposters) || new Set(crew.map((i) => cards[i])).size !== 1) throw new Error("bad deal");

let voteNo = Number(room.voteRound), stale = 0;
for (let guard = 0; guard < 20; guard++) {
  room = await game(funder).getRoom(id);
  const phase = PHASE[Number(room.phase)];
  if (phase === "Clues") {
    const seat = Number(room.clueTurn);
    // A public RPC node can lag a block behind and report the previous turn: wait and read the room again.
    try { await tx(`round ${room.clueRound} clue by P${seat + 1}`, call(game(players[seat]), "submitClue", id, `clue${room.clueRound}${seat}`)); }
    catch (e) { if (++stale > 10) throw e; await new Promise((r) => setTimeout(r, 3000)); }
    guard--; // clues don't count toward the guard
    continue;
  }
  if (phase === "Voting") {
    voteNo++;
    const alive = (i) => !room.eliminated[i];
    const target = voteNo === 1 ? crew.find(alive) : imps.find(alive);
    console.log(`4.${voteNo} Encrypted votes: everyone votes for seat ${target} (${imps.includes(target) ? "an imposter" : "a crew member"})`);
    for (const [i, p] of players.entries()) {
      // A resumed run skips votes that are already in, and late ones the contract would refuse.
      if (!alive(i) || room.hasVoted[i] || Date.now() / 1000 > Number(room.phaseDeadline) - 15) continue;
      const enc = await retry(`P${i + 1} encrypt`, () => sdks[i].encrypt({ values: [{ type: "euint8", value: BigInt(i === target ? (target + 1) % N : target) }], contractAddress: G.address, userAddress: p.address }));
      await tx(`P${i + 1} vote`, call(game(p), "vote", id, enc.encryptedValues[0], enc.inputProof));
    }
    await tx("requestTally", call(game(funder), "requestTally", id));
    const t = await retry("tally decrypt", async () => sdks[0].decryption.decryptPublicValues([...(await game(funder).tallyHandles(id))]));
    await tx("finalizeTally (KMS proof checked)", call(game(funder), "finalizeTally", id, t.abiEncodedClearValues, t.decryptionProof));
    room = await game(funder).getRoom(id);
    console.log(`  totals ${[...room.lastTally].slice(0, N).join("-")} → out: ${Number(room.lastEliminated) === NONE ? "nobody (tie)" : "seat " + room.lastEliminated}`);
    continue;
  }
  if (phase === "RoleReveal") {
    const r = await retry("role decrypt", async () => sdks[0].decryption.decryptPublicValues([...(await game(funder).roleHandle(id))]));
    await tx("finalizeRole (KMS proof checked)", call(game(funder), "finalizeRole", id, r.abiEncodedClearValues, r.decryptionProof));
    room = await game(funder).getRoom(id);
    console.log(`  seat ${room.lastEliminated} was ${room.lastWasImposter ? "an IMPOSTER" : "crew"}; ${room.aliveCount} players still in`);
    continue;
  }
  if (phase === "FinalReveal") {
    console.log(`5. Game over after ${room.voteRound} vote round(s): ${room.crewWon ? "CREW WINS" : "IMPOSTERS WIN"}`);
    const f = await retry("final decrypt", async () => sdks[0].decryption.decryptPublicValues([...(await game(funder).finalHandles(id))]));
    const done = await tx("finalizeGame (KMS proof checked, payouts)", call(game(funder), "finalizeGame", id, f.abiEncodedClearValues, f.decryptionProof));
    const ev = done.logs.map((l) => { try { return game(funder).interface.parseLog(l); } catch { return null; } }).find((e) => e?.name === "Settled");
    console.log("  Settled:", Object.entries(ev.args.toObject()).map(([k, v]) => `${k}=${v}`).join(" "));
    console.log("6. Private cUSDT balances (all rounds so far)");
    const ct = cusdt(provider);
    for (const [i, p] of players.entries()) {
      const h = await ct.confidentialBalanceOf(p.address);
      const out = await retry(`P${i + 1} balance`, () => sdks[i].decryption.decryptValues([{ encryptedValue: h, contractAddress: CUSDT }]));
      console.log(`  P${i + 1}${imps.includes(i) ? " (imposter)" : ""}: ${formatUnits(out[h], 6)} cUSDT`);
    }
    console.log(`\nPASS. ${N} players, room ${id}, settlement tx: https://sepolia.etherscan.io/tx/${done.hash}`);
    process.exit(0);
  }
  throw new Error("unexpected phase " + phase);
}
throw new Error("game did not finish");
