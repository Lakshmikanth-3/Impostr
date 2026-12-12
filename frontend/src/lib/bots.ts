// Practice bots: real players on Sepolia, run by this page, so one person can play a full party game.
// Each bot is a throwaway testnet wallet kept in this browser. It joins, gives clues, votes with a real
// encrypted vote, and runs the proof-checked reveal steps, so nobody has to wait for other people.
// Because this page holds the bots' keys, bot rooms are for practice and demos, not for playing strangers.
import { Contract, Wallet, parseEther, type Signer, type TransactionRequest } from "ethers";
import { CUSDT_ADDR, FAUCET_ADDR, PARTY_ADDR } from "./config";
import { botClue, botTurns, botVote } from "./botBrain";
import { withRetry, type TxStep } from "./game";
import PartyAbi from "./abi/ImposterParty.json";
import {
  createParty, getPartyRoom, pCancel, pDecryptMyCard, pFinalizeGame, pFinalizeRole, pFinalizeTally, pJoin, pRequestTally, pSkip, pVote,
  cusdtBalance, prepareStake, type PRoom,
} from "./party";
import { readProvider } from "./wallet";

const STORE = "impostr-practice-bots";
const TIP = 10_000_000n; // 0.01 gwei
const MIN_FUND = parseEther("0.0001");
// The last seat also deals the cards, so an estimate made earlier is too low. Dealing 10 cards used 8.9M gas on Sepolia.
const joinGas = (size: number) => 3_000_000n + 800_000n * BigInt(size);
/** Gas a bot needs to finish one game: cUSDT, its seat, clues and votes. The host bot also runs every reveal step and the payout. */
const gameGas = (size: number, host: boolean) => joinGas(size) + (host ? 12_000_000n : 3_000_000n);
const CLUE_GAS = 400_000n;
const CLAIM_GAS = 1_500_000n;
const OPERATOR_GAS = 250_000n;
const CTOKEN = ["function isOperator(address,address) view returns (bool)", "function setOperator(address,uint48)"];

type Store = { keys: string[]; rooms: Record<string, number> };
const read = (): Store => {
  try { const s = JSON.parse(localStorage.getItem(STORE) ?? "") as Store; return { keys: s.keys ?? [], rooms: s.rooms ?? {} }; }
  catch { return { keys: [], rooms: {} }; }
};
const write = (s: Store) => localStorage.setItem(STORE, JSON.stringify(s));

/** How many of this browser's bots play in a room; 0 when it isn't one of our practice rooms. */
export const botsInRoom = (id: bigint) => read().rooms[`${PARTY_ADDR.toLowerCase()}:${id}`] ?? 0;
const saveRoom = (id: bigint, count: number) => { const s = read(); s.rooms[`${PARTY_ADDR.toLowerCase()}:${id}`] = count; write(s); };

async function maxFee() {
  const base = (await readProvider.getBlock("latest"))?.baseFeePerGas ?? 1_000_000_000n;
  return base * 3n + TIP;
}

/** Sets fees from the current block: the RPC's own suggestion can be too low and leave a bot stuck. */
class BotWallet extends Wallet {
  async sendTransaction(tx: TransactionRequest) {
    const tip = tx.maxPriorityFeePerGas ? BigInt(tx.maxPriorityFeePerGas) : TIP;
    return super.sendTransaction({ ...tx, maxPriorityFeePerGas: tip, maxFeePerGas: (await maxFee()) - TIP + tip });
  }
}

let pool: BotWallet[] = [];
async function loadBots(count: number): Promise<BotWallet[]> {
  const s = read();
  if (s.keys.length < count) {
    while (s.keys.length < count) s.keys.push(Wallet.createRandom().privateKey);
    write(s); // before any funding: a key that isn't saved would strand its gas money
  }
  const { registerLocalSigner } = await import("./zama");
  while (pool.length < count) {
    const b = new BotWallet(s.keys[pool.length], readProvider);
    registerLocalSigner(b.address, b);
    pool = [...pool, b];
  }
  return pool.slice(0, count);
}

export async function botAddresses(id: bigint) { return (await loadBots(botsInRoom(id))).map((b) => b.address.toLowerCase()); }

/**
 * Tops the bots up from the player's wallet in one transaction; bot 1 passes the rest on. Resolves as soon as
 * that transaction is sent; `ready` settles when every bot has its gas money. No popup when they still have enough.
 */
async function fund(player: Signer, bots: BotWallet[], size: number, step: (label: string) => TxStep): Promise<{ ready: Promise<void> }> {
  const fee = await maxFee();
  const least = bots.map((_, i) => { const w = gameGas(size, i === 0) * fee; return w > MIN_FUND ? w : MIN_FUND; });
  const want = least.map((w) => (w * 3n) / 2n); // some spare, so the next game may need no top-up
  const have = await Promise.all(bots.map((b) => withRetry(() => readProvider.getBalance(b.address))));
  const need = have.map((h, i) => (h < least[i] ? want[i] - h : 0n));
  const others = need.slice(1).reduce((a, b) => a + b, 0n);
  if (need[0] + others === 0n) return { ready: Promise.resolve() };
  const missing = want[0] + others - have[0];
  let paid: Promise<unknown> = Promise.resolve();
  if (missing > 0n) {
    const st = step("Give the bots gas money (Sepolia ETH)");
    st("wallet");
    const tx = await player.sendTransaction({ to: bots[0].address, value: missing });
    st("pending", tx.hash);
    paid = tx.wait();
  }
  const share = async () => {
    await paid;
    let nonce = await bots[0].getNonce();
    const sent = [];
    for (let i = 1; i < bots.length; i++) if (need[i]) sent.push(await bots[0].sendTransaction({ to: bots[i].address, value: need[i], nonce: nonce++ }));
    await Promise.all(sent.map((t) => t.wait()));
  };
  return { ready: share() };
}

/** Test cUSDT for each bot and permission for the game to take its stake, sent together so both land in one block. They last for many games. */
const preparing = new Map<string, Promise<void>>();
function prepare(b: BotWallet, stake: bigint) {
  const running = preparing.get(b.address); // one run at a time per bot, or their nonces would clash
  if (running) return running;
  const p = prepareNow(b, stake).finally(() => preparing.delete(b.address));
  preparing.set(b.address, p);
  return p;
}
async function prepareNow(b: BotWallet, stake: bigint) {
  const t = new Contract(CUSDT_ADDR, CTOKEN, b);
  const [bal, allowed, start] = await Promise.all([withRetry(() => cusdtBalance(b)), t.isOperator(b.address, PARTY_ADDR) as Promise<boolean>, b.getNonce()]);
  let nonce = start;
  const sent: { wait: () => Promise<unknown> }[] = [];
  if (bal < stake) sent.push(await new Contract(FAUCET_ADDR, ["function claim(address)"], b).claim(b.address, { nonce: nonce++, gasLimit: CLAIM_GAS }));
  if (!allowed) sent.push(await t.setOperator(PARTY_ADDR, Math.floor(Date.now() / 1000) + 365 * 86400, { nonce: nonce++, gasLimit: OPERATOR_GAS }));
  await Promise.all(sent.map((x) => x.wait()));
}

/** A practice room opened earlier that the player never joined (for example after rejecting a popup). */
async function unusedRoom(stake: bigint, size: number) {
  const prefix = PARTY_ADDR.toLowerCase() + ":";
  for (const [k, n] of Object.entries(read().rooms).reverse().slice(0, 3)) {
    if (!k.startsWith(prefix) || n !== size - 1) continue;
    const r = await getPartyRoom(BigInt(k.slice(prefix.length)));
    if (r.phase === "Lobby" && r.stake === stake && r.joined === 1 && r.lobbyDeadline > Date.now() / 1000 + 300) return r.id;
  }
}

/**
 * Opens a practice room and seats the player in it. A bot hosts, so the player only funds the bots
 * (first time), approves the stake and joins. The other bots join from the room page.
 */
export async function startBotGame(player: Signer, stake: bigint, size: number, step: (label: string) => TxStep): Promise<bigint> {
  const bots = await loadBots(size - 1);
  const { ready } = await fund(player, bots, size, step);
  const openRoom = async () => {
    const old = await unusedRoom(stake, size);
    if (old) return old;
    await ready;
    // The others get their tokens now, so they can sit down the moment the player does.
    bots.slice(1).forEach((b) => void prepare(b, stake).catch(() => {})); // retried when they join
    await prepare(bots[0], stake);
    const id = await createParty(bots[0], stake, size);
    await joinAsBot(bots[0], id, size);
    saveRoom(id, size - 1);
    return id;
  };
  // The bots set up the room while the player reads the approval popup.
  const room = openRoom();
  room.catch(() => {}); // reported below, after the approval
  await prepareStake(player, stake, step);
  step("The host bot is opening the room")("pending");
  const id = await room;
  await pJoin(player, id, step("Take your seat"));
  return id;
}

const joinAsBot = async (b: BotWallet, id: bigint, size: number) => (await new Contract(PARTY_ADDR, PartyAbi, b).joinRoom(id, { gasLimit: joinGas(size) })).wait();

const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((r) => { const t = setTimeout(r, ms); signal.addEventListener("abort", () => { clearTimeout(t); r(); }, { once: true }); });

/** Plays every bot's part in a room until the game ends or `signal` aborts. Safe to restart after a page reload. */
export async function runBots(id: bigint, signal: AbortSignal, say: (status: string) => void, changed: () => void) {
  const bots = await loadBots(botsInRoom(id));
  const lead = bots[0];
  const cards = new Map<string, Promise<number | undefined>>();
  const done = new Set<string>(); // confirmed moves, so a lagging RPC node can't make a bot repeat one
  const card = (b: BotWallet) => {
    if (!cards.has(b.address)) cards.set(b.address, withRetry(() => pDecryptMyCard(b, id), 3).catch(() => { cards.delete(b.address); return undefined; }));
    return cards.get(b.address)!;
  };

  const turn = async (r: PRoom) => {
    const seatOf = (b: BotWallet) => r.players.findIndex((p) => p.toLowerCase() === b.address.toLowerCase());
    const bySeat = new Map(bots.map((b) => [seatOf(b), b] as const).filter(([s]) => s >= 0));
    const now = Date.now() / 1000;
    if (r.phase === "Lobby") {
      if (now >= r.lobbyDeadline && r.joined < 4) { say("Not enough players: refunding every stake…"); await pCancel(lead, id); return; }
      // Keep a seat free until the player has joined.
      if (r.players.slice(0, r.joined).every((p) => bots.some((b) => b.address.toLowerCase() === p.toLowerCase()))) return;
      const waiting = bots.filter((b) => seatOf(b) < 0 && !done.has(`join-${b.address}`)).slice(0, r.maxPlayers - r.joined);
      if (!waiting.length) return;
      say(`${waiting.length} bot${waiting.length > 1 ? "s are" : " is"} taking a seat…`);
      const res = await Promise.allSettled(waiting.map(async (b) => { await prepare(b, r.stake); await joinAsBot(b, id, r.maxPlayers); done.add(`join-${b.address}`); }));
      const bad = res.find((x) => x.status === "rejected");
      if (bad) throw (bad as PromiseRejectedResult).reason;
      return;
    }
    if (r.phase === "Clues") {
      bySeat.forEach((b) => void card(b)); // open cards early, in parallel
      if (now >= r.phaseDeadline) { say("Time's up: skipping the missing clues…"); await pSkip(lead, id); return; }
      const turns = botTurns(r, (s) => bySeat.has(s)).filter((t) => !done.has(`clue-${t.seat}-${t.round}`));
      if (!turns.length || turns[0].seat !== r.clueTurn || turns[0].round !== r.clueRound) { say(bySeat.has(r.clueTurn) ? "Waiting for the next block…" : "Your turn: give a clue."); return; }
      say(turns.length > 1 ? "The bots are thinking of clues…" : "A bot is thinking of a clue…");
      const heard = r.clues.flat().filter(Boolean);
      const sent: Promise<unknown>[] = [];
      for (const [k, t] of turns.entries()) {
        const b = bySeat.get(t.seat)!;
        const clue = botClue(await card(b), heard);
        heard.push(clue);
        // Earlier seats pay a higher tip, so the clues land in seat order inside one block. If a block
        // orders them differently, the early ones revert and are simply sent again on the next pass.
        const tx = await new Contract(PARTY_ADDR, PartyAbi, b).submitClue(id, clue, { gasLimit: CLUE_GAS, maxPriorityFeePerGas: TIP * BigInt(turns.length - k) });
        sent.push(tx.wait().then(() => done.add(`clue-${t.seat}-${t.round}`)));
      }
      await Promise.allSettled(sent);
      return;
    }
    if (r.phase === "Voting") {
      if (r.votes === r.aliveCount || now >= r.phaseDeadline) { say("All votes are in: counting them…"); await pRequestTally(lead, id); return; }
      const alive = r.eliminated.slice(0, r.joined).map((x) => !x);
      const clues = alive.map((_, s) => r.clues.slice(0, r.clueRound).map((round) => round[s]));
      const voters = [...bySeat].filter(([s]) => alive[s] && !r.hasVoted[s] && !done.has(`vote-${s}-${r.voteRound}`));
      if (!voters.length) { say("The bots have voted. Waiting for the last vote…"); return; }
      say("The bots are sealing their votes…");
      const res = await Promise.allSettled(voters.map(async ([s, b]) => {
        await pVote(b, id, botVote(s, await card(b), clues, alive), undefined, lead.address);
        done.add(`vote-${s}-${r.voteRound}`);
        changed();
      }));
      const bad = res.find((x) => x.status === "rejected");
      if (bad) throw (bad as PromiseRejectedResult).reason;
      return;
    }
    if (r.phase === "Tallying") { say("Checking the vote totals with a decryption proof…"); await pFinalizeTally(lead, id); return; }
    if (r.phase === "RoleReveal") { say("Opening the voted-out player's role…"); await pFinalizeRole(lead, id); return; }
    if (r.phase === "FinalReveal") { say("Revealing everything and paying out…"); await pFinalizeGame(lead, id); }
  };

  while (!signal.aborted) {
    try {
      const r = await getPartyRoom(id);
      if (r.phase === "Settled" || r.phase === "Cancelled" || r.phase === "None") return;
      await turn(r);
      changed();
    } catch (e) {
      console.warn("bot move failed, retrying", e);
      say("A bot's move didn't go through. Trying again…");
      await sleep(2500, signal);
    }
    await sleep(1500, signal);
  }
}
