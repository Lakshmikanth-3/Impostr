import { Contract, type ContractTransactionResponse, type DeferredTopicFilter, type JsonRpcSigner } from "ethers";
import GameAbi from "./abi/ImposterGame.json";
import TokenAbi from "./abi/TestUSD.json";
import CTokenAbi from "./abi/ConfidentialTestUSD.json";
import { ADDR, DEPLOY_BLOCK, MODE, OFFICIAL_CUSDT, SYM } from "./config";
import { readProvider } from "./wallet";
// The FHE SDK (WASM) is large, so it loads only when a player first decrypts or votes.
export const getZama = async (addr: string) => (await import("./zama")).getZama(addr);

export const PHASES = ["None", "Lobby", "Clues", "Voting", "Revealing", "Settled", "Cancelled"] as const;
export type Phase = (typeof PHASES)[number];

export type Room = {
  id: bigint; phase: Phase; joined: number; clueTurn: number; votes: number; crewWon: boolean;
  revealedImposter: number; revealedWord: number; lobbyDeadline: number; clueDeadline: number; voteDeadline: number;
  stake: bigint; shares: bigint; players: string[]; clues: string[]; hasVoted: boolean[]; revealedVotes: number[];
};

export const gameRead = () => new Contract(ADDR.game, GameAbi, readProvider);
export const tokenRead = () => new Contract(ADDR.token, TokenAbi, readProvider);
const gameW = (s: JsonRpcSigner) => new Contract(ADDR.game, GameAbi, s);
const tokenW = (s: JsonRpcSigner) => new Contract(ADDR.token, TokenAbi, s);

export async function getRoom(id: bigint): Promise<Room> {
  const v = await gameRead().getRoom(id);
  return {
    id, phase: PHASES[Number(v.phase)], joined: Number(v.joined), clueTurn: Number(v.clueTurn), votes: Number(v.votes),
    crewWon: v.crewWon, revealedImposter: Number(v.revealedImposter), revealedWord: Number(v.revealedWord),
    lobbyDeadline: Number(v.lobbyDeadline), clueDeadline: Number(v.clueDeadline), voteDeadline: Number(v.voteDeadline),
    stake: v.stake, shares: v.shares, players: [...v.players], clues: [...v.clues],
    hasVoted: [...v.hasVoted], revealedVotes: [...v.revealedVotes].map(Number),
  };
}

export const seatOf = (room: Room, addr?: string) =>
  addr ? room.players.findIndex((p) => p.toLowerCase() === addr.toLowerCase()) : -1;

export type TxStep = (s: "wallet" | "pending" | "done", hash?: string) => void;

/** Wallet gas estimates can come in too low here (vault interest accrues between estimate and mining), so add 50%. Unused gas is not charged. */
export async function call(c: Contract, fn: string, ...args: unknown[]): Promise<ContractTransactionResponse> {
  const m = c.getFunction(fn);
  return m(...args, { gasLimit: ((await m.estimateGas(...args)) * 3n) / 2n });
}

export async function send(p: Promise<ContractTransactionResponse>, step?: TxStep) {
  step?.("wallet");
  const tx = await p;
  step?.("pending", tx.hash);
  const r = await tx.wait();
  step?.("done", tx.hash);
  return r!;
}

export async function tokenBalance(addr: string): Promise<bigint> { return tokenRead().balanceOf(addr); }

/** 1,000 test tokens: Zama's USDTMock mint, TestUSD's faucet, or LINK6 (which mints through Aave's faucet). */
export async function faucet(s: JsonRpcSigner, step?: TxStep) {
  // Zama's registry USDTMock has a public mint(to, amount) instead of faucet().
  if (MODE !== "aave" && OFFICIAL_CUSDT)
    return send(call(new Contract(ADDR.token, ["function mint(address,uint256)"], s), "mint", await s.getAddress(), 1000_000000n), step);
  return send(call(tokenW(s), "faucet"), step);
}

export async function ensureAllowance(s: JsonRpcSigner, amount: bigint, step?: TxStep) {
  const owner = await s.getAddress();
  const cur: bigint = await tokenRead().allowance(owner, ADDR.game);
  if (cur >= amount) return;
  // USDT-style tokens (like Zama's test USDT) refuse to change one non-zero allowance to another: reset to 0 first.
  if (cur > 0n) await send(call(tokenW(s), "approve", ADDR.game, 0n), step);
  await send(call(tokenW(s), "approve", ADDR.game, amount), step);
}

export async function createRoom(s: JsonRpcSigner, stake: bigint, step?: TxStep): Promise<bigint> {
  const r = await send(call(gameW(s), "createRoom", stake), step);
  const g = gameW(s);
  for (const log of r.logs) {
    try { const ev = g.interface.parseLog(log); if (ev?.name === "RoomCreated") return ev.args.roomId as bigint; } catch { /* other contract */ }
  }
  throw new Error("Room created but its id was not found in the receipt.");
}

export const joinRoom = (s: JsonRpcSigner, id: bigint, step?: TxStep) => send(call(gameW(s), "joinRoom", id), step);
export const cancelRoom = (s: JsonRpcSigner, id: bigint, step?: TxStep) => send(call(gameW(s), "cancelRoom", id), step);
export const submitClue = (s: JsonRpcSigner, id: bigint, clue: string, step?: TxStep) => send(call(gameW(s), "submitClue", id, clue), step);
export const skipClue = (s: JsonRpcSigner, id: bigint, step?: TxStep) => send(call(gameW(s), "skipClue", id), step);
export const requestReveal = (s: JsonRpcSigner, id: bigint, step?: TxStep) => send(call(gameW(s), "requestReveal", id), step);

/** The relayer can reject a just-signed permit for a few seconds (its clock lags). Wait and retry that case only. */
export async function retryDecrypt<T>(fn: () => Promise<T>, tries = 5): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= tries || !/requestValidity|validation_failed/i.test((e as Error)?.message ?? "")) throw e;
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
}

/** Decrypts the caller's own card with a user-signed permit. Returns 255 for the imposter, else a word index. */
export async function decryptMyCard(s: JsonRpcSigner, id: bigint): Promise<number> {
  const addr = await s.getAddress();
  const handle: string = await gameW(s).getMyCard(id);
  const sdk = await getZama(addr);
  const out = await retryDecrypt(() => sdk.decryption.decryptValues([{ encryptedValue: handle as `0x${string}`, contractAddress: ADDR.game }]));
  return Number(out[handle as `0x${string}`]);
}

/** Encrypts the chosen seat in the browser and submits it. The plaintext choice never leaves this device. */
export async function vote(s: JsonRpcSigner, id: bigint, seat: number, step?: TxStep) {
  const addr = await s.getAddress();
  const enc = await (await getZama(addr)).encrypt({ values: [{ type: "euint8", value: BigInt(seat) }], contractAddress: ADDR.game, userAddress: addr as `0x${string}` });
  return send(call(gameW(s), "vote", id, enc.encryptedValues[0], enc.inputProof), step);
}

/** Fetches the public decryption + KMS proof and lets the contract verify it. No result is shown before this succeeds. */
export async function finalizeReveal(s: JsonRpcSigner, id: bigint, step?: TxStep) {
  const addr = await s.getAddress();
  const handles: string[] = [...(await gameRead().revealHandles(id))];
  const res = await (await getZama(addr)).decryption.decryptPublicValues(handles as `0x${string}`[]);
  return send(call(gameW(s), "finalizeReveal", id, res.abiEncodedClearValues, res.decryptionProof), step);
}

/** Encrypted ctUSD / cLINK balance handle; only the holder can decrypt it. */
export async function decryptMyCtusd(s: JsonRpcSigner): Promise<bigint> {
  const addr = await s.getAddress();
  const handle: string = await new Contract(ADDR.cToken, CTokenAbi, readProvider).confidentialBalanceOf(addr);
  if (/^0x0+$/.test(handle)) return 0n;
  const sdk = await getZama(addr);
  const out = await retryDecrypt(() => sdk.decryption.decryptValues([{ encryptedValue: handle as `0x${string}`, contractAddress: ADDR.cToken }]));
  return BigInt(out[handle as `0x${string}`] as bigint);
}

/** Public RPCs cap eth_getLogs at 50,000 blocks, so search in pages from the deploy block. */
const LOG_PAGE = 45_000;
export async function queryAll(filter: DeferredTopicFilter) {
  const g = gameRead();
  const latest = await readProvider.getBlockNumber();
  const ranges: [number, number][] = [];
  for (let from = DEPLOY_BLOCK || Math.max(0, latest - LOG_PAGE); from <= latest; from += LOG_PAGE) ranges.push([from, Math.min(from + LOG_PAGE - 1, latest)]);
  return (await inBatches(ranges, ([f, t]) => withRetry(() => g.queryFilter(filter, f, t)))).flat();
}

/** Retries a public-RPC read a few times: free endpoints rate-limit bursts with vague errors ("could not coalesce"). */
export async function withRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) { if (i >= tries) throw e; await new Promise((r) => setTimeout(r, 400 * 2 ** i)); }
  }
}

/** Maps items to promises a few at a time, so a page never fires dozens of RPC calls at once. */
export async function inBatches<T, U>(items: T[], fn: (x: T) => Promise<U>, size = 4): Promise<U[]> {
  const out: U[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

/** Rooms the given address joined, newest first, from public PlayerJoined events. */
export async function myRoomIds(addr: string): Promise<bigint[]> {
  const g = gameRead();
  const logs = await queryAll(g.filters.PlayerJoined(null, null, addr));
  return [...new Set(logs.map((l) => ("args" in l ? (l.args[0] as bigint) : 0n)))].filter(Boolean).reverse();
}

export async function openRoomIds(limit = 12): Promise<bigint[]> {
  const next: bigint = await gameRead().nextRoomId();
  const ids: bigint[] = [];
  for (let i = next - 1n; i >= 1n && ids.length < limit * 3; i--) ids.push(i);
  const rooms = await Promise.all(ids.map(getRoom));
  return rooms.filter((r) => r.phase === "Lobby" && r.lobbyDeadline * 1000 > Date.now()).slice(0, limit).map((r) => r.id);
}

/**
 * Quick match: seats the player in the fullest open room with this stake (so games start
 * sooner), or opens a new room if none fits. Rooms closing within 2 minutes are skipped.
 */
export async function quickMatch(s: JsonRpcSigner, stake: bigint, step?: (label: string) => TxStep): Promise<bigint> {
  const me = (await s.getAddress()).toLowerCase();
  const rooms = await Promise.all((await openRoomIds(30)).map(getRoom));
  const soon = Date.now() / 1000 + 120;
  const fit = rooms
    .filter((r) => r.stake === stake && r.joined < 4 && r.lobbyDeadline > soon && !r.players.some((p) => p.toLowerCase() === me))
    .sort((a, b) => b.joined - a.joined || Number(a.id - b.id))[0];
  await ensureAllowance(s, stake, step?.(`Approve ${SYM}`));
  if (fit) {
    await joinRoom(s, fit.id, step?.(`Join room #${fit.id}`));
    return fit.id;
  }
  const id = await createRoom(s, stake, step?.("Open a new room"));
  await joinRoom(s, id, step?.("Take your seat"));
  return id;
}

export type Settled = { roomId: bigint; imposterSeat: number; wordIndex: number; crewWon: boolean; yieldPerWinner: bigint; tx: string };
export async function settledRounds(): Promise<Settled[]> {
  const g = gameRead();
  const logs = await queryAll(g.filters.Settled());
  return logs.map((l) => {
    const a = (l as unknown as { args: unknown[] }).args;
    return { roomId: a[0] as bigint, imposterSeat: Number(a[1]), wordIndex: Number(a[2]), crewWon: a[3] as boolean, yieldPerWinner: a[4] as bigint, tx: l.transactionHash };
  });
}

/** Maps wallet/contract errors to plain words. Never hides that something failed. */
export function friendlyError(e: unknown): string {
  const err = e as { code?: string | number; shortMessage?: string; message?: string; revert?: { name?: string }; info?: { error?: { code?: number } } };
  if (err?.code === "ACTION_REJECTED" || err?.code === 4001 || err?.info?.error?.code === 4001) return "You rejected the request in your wallet. Nothing was sent.";
  const name = err?.revert?.name ?? /reverted with custom error '(\w+)/.exec(err?.message ?? "")?.[1];
  const map: Record<string, string> = {
    WrongPhase: "The room is not in the right stage for that. Refresh to see where it is.",
    NotPlayer: "This wallet is not seated in this room.",
    AlreadyJoined: "This wallet already has a seat in this room.",
    NotYourTurn: "It is not your turn to give a clue yet.",
    ClueTooLong: "That clue is too long. Use a single short word.",
    AlreadyVoted: "Your vote is already sealed.",
    TooEarly: "Too early: the timer for this stage has not run out.",
    TooLate: "Too late: the timer for this stage has run out.",
    BadStake: "The stake must be more than zero.",
    BadSize: "A room is for 4 to 10 players.",
    NotEnoughPlayers: "At least 4 players must be seated to start.",
    Eliminated_: "You were voted out of this game, so you can't give clues or vote. You still get your stake back, and you win if your side wins.",
  };
  if (name && map[name]) return map[name];
  const m = err?.shortMessage ?? err?.message ?? String(e);
  if (/insufficient funds/i.test(m)) return "Not enough Sepolia ETH to pay gas. Get some from a Sepolia faucet.";
  if (/transfer amount exceeds balance|ERC20InsufficientBalance/i.test(m)) return `Not enough ${SYM}. Use the faucet in your wallet page.`;
  if (/missing revert data/i.test(m)) return "The game has already moved past that step. Nothing was sent; this page updates in a moment.";
  if (/timeout|timed out/i.test(m)) return "The privacy service is taking too long. Your card is still safe and sealed. Try again in a moment.";
  if (MODE === "aave" && /reverted|CALL_EXCEPTION/i.test(m))
    return "The transaction was refused. If this was the reveal, Aave may not have enough cash to pay back the stakes right now: nothing is lost, the room waits, and you can press Verify the result again later.";
  return m.length > 220 ? m.slice(0, 220) + "…" : m;
}
