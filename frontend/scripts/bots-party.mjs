// Bot players for a real Sepolia PARTY room (4-10 players), so one person can play a full party game in the browser.
//   npm run bots:party -- <roomId> [bots]     e.g. npm run bots:party -- 3 5   (5 bots join room 3)
// Uses the test wallets from .e2e-party-wallets.json (created and funded by `npm run e2e:party`).
// Bots join, give a clue on their turn, cast random encrypted votes for players still in, and run every
// verification step (vote totals, voted-out role, final payout) so the game never waits on you.
import fs from "node:fs";
import { Contract, JsonRpcProvider, Wallet } from "ethers";
import { MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { createConfig } from "@zama-fhe/sdk/ethers";
import { node } from "@zama-fhe/sdk/node";
import { sepolia } from "@zama-fhe/sdk/chains";

const [roomArg, countArg] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!/^\d+$/.test(roomArg ?? "")) { console.log("Usage: npm run bots:party -- <roomId> [number of bots, 1-9]"); process.exit(1); }
const id = BigInt(roomArg);
const here = new URL("..", import.meta.url);
const store = new URL(".e2e-party-wallets.json", here);
if (!fs.existsSync(store)) { console.log("No bot wallets yet. Run `npm run e2e:party` once to create and fund them."); process.exit(1); }
const RPC = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
const provider = new JsonRpcProvider(RPC, 11155111, { staticNetwork: true });
const G = JSON.parse(fs.readFileSync(new URL("../deployments/sepolia/ImposterParty.json", here), "utf8"));
const F = JSON.parse(fs.readFileSync(new URL("../deployments/sepolia/ConfidentialFaucet.json", here), "utf8"));
const CUSDT = "0x4E7B06D78965594eB5EF5414c357ca21E1554491";
const CT = ["function confidentialBalanceOf(address) view returns (bytes32)", "function isOperator(address,address) view returns (bool)", "function setOperator(address,uint48)"];
const bots = JSON.parse(fs.readFileSync(store, "utf8")).slice(0, Math.min(9, Number(countArg ?? 9))).map((k) => new Wallet(k, provider));
const chain = { ...sepolia, network: RPC };
const sdk = new Map(bots.map((b) => { const s = new MemoryStorage(); return [b.address, new ZamaSDK(createConfig({ chains: [chain], signer: b, relayers: { [chain.id]: node() }, storage: s, permitStorage: s, telemetry: "off" }))]; }));
const CLUES = ["tasty", "round", "classic", "fun", "warm", "big", "famous", "shiny", "loud", "quick", "soft", "bright", "old", "fresh"];
const call = async (c, fn, ...a) => (await c[fn](...a, { gasLimit: ((await c[fn].estimateGas(...a)) * 3n) / 2n })).wait();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(new Date().toLocaleTimeString(), m);
const g = (w) => new Contract(G.address, G.abi, w);
const PHASE = ["None", "Lobby", "Clues", "Voting", "Tallying", "RoleReveal", "FinalReveal", "Settled", "Cancelled"];
const voted = new Set();

say(`${bots.length} bots watching party room ${id}`);
for (;;) {
  let r;
  try { r = await g(provider).getRoom(id); } catch (e) { say("read failed, retrying: " + e.shortMessage); await sleep(6000); continue; }
  const phase = PHASE[Number(r.phase)];
  const seat = (b) => [...r.players].slice(0, Number(r.joined)).findIndex((p) => p.toLowerCase() === b.address.toLowerCase());
  const lead = bots.find((b) => seat(b) >= 0) ?? bots[0];
  try {
    if (phase === "None") { say("Room does not exist."); break; }
    if (phase === "Lobby") {
      const b = bots.find((x) => seat(x) < 0);
      if (b && Number(r.joined) < Number(r.maxPlayers)) {
        const t = new Contract(CUSDT, CT, b);
        if (/^0x0+$/.test(await t.confidentialBalanceOf(b.address))) await call(new Contract(F.address, F.abi, b), "claim", b.address);
        if (!(await t.isOperator(b.address, G.address))) await call(t, "setOperator", G.address, Math.floor(Date.now() / 1000) + 30 * 86400);
        await call(g(b), "joinRoom", id);
        say(`${b.address.slice(0, 8)} joined (${Number(r.joined) + 1}/${r.maxPlayers})`);
        continue; // re-read right away
      }
    }
    if (phase === "Clues") {
      const b = bots.find((x) => seat(x) === Number(r.clueTurn));
      if (b) {
        // Never repeat a clue anyone already gave in this game.
        const used = new Set((await g(b).getClues(id)).flat().map((x) => String(x).toLowerCase()));
        const fresh = CLUES.filter((x) => !used.has(x));
        const c = (fresh.length ? fresh : CLUES)[Math.floor(Math.random() * (fresh.length || CLUES.length))]; await call(g(b), "submitClue", id, c); say(`${b.address.slice(0, 8)} clue "${c}" (round ${Number(r.clueRound) + 1})`); continue; }
    }
    if (phase === "Voting") {
      for (const b of bots) {
        const s = seat(b);
        const key = `${b.address}-${r.voteRound}`;
        if (s < 0 || r.eliminated[s] || r.hasVoted[s] || voted.has(key)) continue;
        const alive = [...Array(Number(r.joined)).keys()].filter((x) => x !== s && !r.eliminated[x]);
        const target = alive[Math.floor(Math.random() * alive.length)];
        const enc = await sdk.get(b.address).encrypt({ values: [{ type: "euint8", value: BigInt(target) }], contractAddress: G.address, userAddress: b.address });
        await call(g(b), "vote", id, enc.encryptedValues[0], enc.inputProof);
        voted.add(key);
        say(`${b.address.slice(0, 8)} sealed a vote`);
      }
      if (Number(r.votes) === Number(r.aliveCount)) { await call(g(lead), "requestTally", id); say("all votes in: totals opened for decryption"); }
    }
    const verify = async (handlesFn, finalizeFn, label) => {
      const res = await sdk.get(lead.address).decryption.decryptPublicValues([...(await g(provider)[handlesFn](id))]);
      await call(g(lead), finalizeFn, id, res.abiEncodedClearValues, res.decryptionProof);
      say(label);
    };
    if (phase === "Tallying") await verify("tallyHandles", "finalizeTally", "vote totals verified");
    if (phase === "RoleReveal") await verify("roleHandle", "finalizeRole", `role of seat ${r.lastEliminated} verified`);
    if (phase === "FinalReveal") await verify("finalHandles", "finalizeGame", "game settled, everyone paid");
    if (phase === "Settled" || phase === "Cancelled") { say(phase === "Settled" ? "Game over. Bots done." : "Room cancelled."); break; }
  } catch (e) { say("action failed, will retry: " + (e.shortMessage ?? e.message).slice(0, 160)); }
  await sleep(6000);
}
process.exit(0);
