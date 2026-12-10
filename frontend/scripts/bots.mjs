// Bot players for a real Sepolia room, so one person can test a full game in the browser.
//   npm run bots -- <roomId> [bots]          main game (Zama's official cUSDT), e.g. npm run bots -- 5 3
//   npm run bots -- <roomId> [bots] --aave   the Aave real-yield (LINK) game
// Uses the 3 test wallets from .e2e-wallets.json (created and funded by `npm run e2e`).
// Bots join, give a clue on their turn, cast a random encrypted vote, and finish the reveal.
import fs from "node:fs";
import { Contract, JsonRpcProvider, Wallet } from "ethers";
import { MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { createConfig } from "@zama-fhe/sdk/ethers";
import { node } from "@zama-fhe/sdk/node";
import { sepolia } from "@zama-fhe/sdk/chains";

const AAVE = process.argv.includes("--aave");
const [roomArg, countArg] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!/^\d+$/.test(roomArg ?? "")) { console.log("Usage: npm run bots -- <roomId> [number of bots, 1-3]"); process.exit(1); }
const id = BigInt(roomArg);
const here = new URL("..", import.meta.url);
const store = new URL(".e2e-wallets.json", here);
if (!fs.existsSync(store)) { console.log("No bot wallets yet. Run `npm run e2e -- --check` then `npm run e2e` once to create and fund them."); process.exit(1); }
const RPC = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
const provider = new JsonRpcProvider(RPC, 11155111, { staticNetwork: true });
const dep = (n) => JSON.parse(fs.readFileSync(new URL(`../deployments/sepolia/${n}.json`, here), "utf8"));
const ERC20 = ["function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function mint(address,uint256)", "function faucet()"];
const G = dep(AAVE ? "ImposterGameLink" : "ImposterGameUSDT");
const T = { address: AAVE ? dep("Link6").address : "0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0", abi: ERC20 };
const bots = JSON.parse(fs.readFileSync(store, "utf8")).slice(0, Math.min(3, Number(countArg ?? 3))).map((k) => new Wallet(k, provider));
const chain = { ...sepolia, network: RPC };
const sdk = new Map(bots.map((b) => { const s = new MemoryStorage(); return [b.address, new ZamaSDK(createConfig({ chains: [chain], signer: b, relayers: { [chain.id]: node() }, storage: s, permitStorage: s, telemetry: "off" }))]; }));
const CLUES = ["tasty", "round", "classic", "fun", "warm", "big", "famous", "shiny", "loud", "quick"];
const call = async (c, fn, ...a) => (await c[fn](...a, { gasLimit: ((await c[fn].estimateGas(...a)) * 3n) / 2n })).wait();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => console.log(new Date().toLocaleTimeString(), m);
const done = new Set();

say(`Bots ${bots.map((b) => b.address.slice(0, 8)).join(", ")} watching room ${id}`);
for (;;) {
  let r;
  try { r = await new Contract(G.address, G.abi, provider).getRoom(id); } catch (e) { say("read failed, retrying: " + e.shortMessage); await sleep(6000); continue; }
  const phase = Number(r.phase);
  const seat = (b) => [...r.players].findIndex((p) => p.toLowerCase() === b.address.toLowerCase());
  try {
    if (phase === 0) { say("Room does not exist."); break; }
    if (phase === 1) {
      for (const b of bots) {
        if (seat(b) >= 0 || Number(r.joined) >= 4) continue;
        const t = new Contract(T.address, T.abi, b);
        if ((await t.balanceOf(b.address)) < r.stake) await (AAVE ? call(t, "faucet") : call(t, "mint", b.address, r.stake * 10n));
        { const cur = await t.allowance(b.address, G.address); if (cur < r.stake) { if (cur > 0n) await call(t, "approve", G.address, 0n); await call(t, "approve", G.address, r.stake); } }
        await call(new Contract(G.address, G.abi, b), "joinRoom", id);
        say(`${b.address.slice(0, 8)} joined`);
        break; // re-read the room after each join
      }
    }
    if (phase === 2) {
      const b = bots.find((x) => seat(x) === Number(r.clueTurn));
      if (b) { const c = CLUES[Math.floor(Math.random() * CLUES.length)]; await call(new Contract(G.address, G.abi, b), "submitClue", id, c); say(`${b.address.slice(0, 8)} clue "${c}"`); }
    }
    if (phase === 3) {
      for (const b of bots) {
        const s = seat(b);
        if (s < 0 || r.hasVoted[s] || done.has(b.address)) continue;
        const target = [0, 1, 2, 3].filter((x) => x !== s)[Math.floor(Math.random() * 3)];
        const enc = await sdk.get(b.address).encrypt({ values: [{ type: "euint8", value: BigInt(target) }], contractAddress: G.address, userAddress: b.address });
        await call(new Contract(G.address, G.abi, b), "vote", id, enc.encryptedValues[0], enc.inputProof);
        done.add(b.address);
        say(`${b.address.slice(0, 8)} sealed a vote`);
      }
      if (Number(r.votes) === 4) { await call(new Contract(G.address, G.abi, bots[0]), "requestReveal", id); say("reveal requested"); }
    }
    if (phase === 4) {
      const g = new Contract(G.address, G.abi, bots[0]);
      const res = await sdk.get(bots[0].address).decryption.decryptPublicValues([...(await g.revealHandles(id))]);
      const rc = await call(g, "finalizeReveal", id, res.abiEncodedClearValues, res.decryptionProof);
      say(`settled: https://sepolia.etherscan.io/tx/${rc.hash}`);
    }
    if (phase >= 5) { say(phase === 5 ? "Game over. Bots done." : "Room cancelled."); break; }
  } catch (e) { say("action failed, will retry: " + (e.shortMessage ?? e.message).slice(0, 160)); }
  await sleep(6000);
}
process.exit(0);
