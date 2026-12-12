// The party game (4-10 players): same flow as the 4-player game, plus clue rounds, eliminations and
// role reveals. It always runs on the main token and vault (Zama's official USDT / cUSDT).
import { Contract, type DeferredTopicFilter, type Signer } from "ethers";
import PartyAbi from "./abi/ImposterParty.json";
import TokenAbi from "./abi/TestUSD.json";
import { MAIN_ADDR, PARTY_ADDR, PARTY_DEPLOY_BLOCK } from "./config";
import { readProvider } from "./wallet";
import { call, getZama, inBatches, retryDecrypt, send, withRetry, type TxStep } from "./game";

export const PARTY_SYM = "USDT";
export const PARTY_CSYM = "cUSDT";
export const NONE = 255;
export const P_PHASES = ["None", "Lobby", "Clues", "Voting", "Tallying", "RoleReveal", "FinalReveal", "Settled", "Cancelled"] as const;
export type PPhase = (typeof P_PHASES)[number];

export type PRoom = {
  id: bigint; phase: PPhase; host: string; maxPlayers: number; joined: number; numImposters: number; aliveCount: number;
  impostersCaught: number; clueRound: number; cluesBeforeVote: number; clueTurn: number; voteRound: number; maxVoteRounds: number;
  votes: number; lastEliminated: number; lastWasImposter: boolean; crewWon: boolean; revealedImp1: number; revealedImp2: number;
  revealedWord: number; lobbyDeadline: number; phaseDeadline: number; stake: bigint; players: string[]; eliminated: boolean[];
  hasVoted: boolean[]; lastTally: number[]; clues: string[][];
};

/** Rules shown to players before they join; they match ImposterParty.impostersFor / voteRoundsFor. */
export const impostersFor = (n: number) => (n >= 8 ? 2 : 1);
export const voteRoundsFor = (n: number) => Math.floor((n - 1) / 2);

export const partyRead = () => new Contract(PARTY_ADDR, PartyAbi, readProvider);
const partyW = (s: Signer) => new Contract(PARTY_ADDR, PartyAbi, s);
const tokenRead = () => new Contract(MAIN_ADDR.token, TokenAbi, readProvider);

export async function getPartyRoom(id: bigint): Promise<PRoom> {
  const g = partyRead();
  const [v, clues] = await Promise.all([g.getRoom(id), g.getClues(id)]);
  const n = (x: unknown) => Number(x);
  return {
    id, phase: P_PHASES[n(v.phase)], host: v.host, maxPlayers: n(v.maxPlayers), joined: n(v.joined), numImposters: n(v.numImposters),
    aliveCount: n(v.aliveCount), impostersCaught: n(v.impostersCaught), clueRound: n(v.clueRound), cluesBeforeVote: n(v.cluesBeforeVote),
    clueTurn: n(v.clueTurn), voteRound: n(v.voteRound), maxVoteRounds: n(v.maxVoteRounds), votes: n(v.votes),
    lastEliminated: n(v.lastEliminated), lastWasImposter: v.lastWasImposter, crewWon: v.crewWon, revealedImp1: n(v.revealedImp1),
    revealedImp2: n(v.revealedImp2), revealedWord: n(v.revealedWord), lobbyDeadline: n(v.lobbyDeadline), phaseDeadline: n(v.phaseDeadline),
    stake: v.stake, players: [...v.players], eliminated: [...v.eliminated], hasVoted: [...v.hasVoted], lastTally: [...v.lastTally].map(n),
    clues: [...clues].map((r: string[]) => [...r]),
  };
}

export async function partyAllowance(s: Signer, amount: bigint, step?: TxStep) {
  const cur: bigint = await tokenRead().allowance(await s.getAddress(), PARTY_ADDR);
  if (cur >= amount) return;
  const t = new Contract(MAIN_ADDR.token, TokenAbi, s);
  // USDT-style tokens refuse to change one non-zero allowance to another: reset to 0 first.
  if (cur > 0n) await send(call(t, "approve", PARTY_ADDR, 0n), step);
  await send(call(t, "approve", PARTY_ADDR, amount), step);
}

export async function createParty(s: Signer, stake: bigint, size: number, step?: TxStep): Promise<bigint> {
  const r = await send(call(partyW(s), "createRoom", stake, size), step);
  const g = partyW(s);
  for (const log of r.logs) {
    try { const ev = g.interface.parseLog(log); if (ev?.name === "RoomCreated") return ev.args.roomId as bigint; } catch { /* other contract */ }
  }
  throw new Error("Room created but its id was not found in the receipt.");
}

export const pJoin = (s: Signer, id: bigint, step?: TxStep) => send(call(partyW(s), "joinRoom", id), step);
export const pStart = (s: Signer, id: bigint, step?: TxStep) => send(call(partyW(s), "startGame", id), step);
export const pCancel = (s: Signer, id: bigint, step?: TxStep) => send(call(partyW(s), "cancelRoom", id), step);
export const pClue = (s: Signer, id: bigint, clue: string, step?: TxStep) => send(call(partyW(s), "submitClue", id, clue), step);
export const pSkip = (s: Signer, id: bigint, step?: TxStep) => send(call(partyW(s), "skipClue", id), step);
export const pRequestTally = (s: Signer, id: bigint, step?: TxStep) => send(call(partyW(s), "requestTally", id), step);

export async function pDecryptMyCard(s: Signer, id: bigint): Promise<number> {
  const addr = await s.getAddress();
  const handle: string = await partyW(s).getMyCard(id);
  const sdk = await getZama(addr);
  const out = await retryDecrypt(() => sdk.decryption.decryptValues([{ encryptedValue: handle as `0x${string}`, contractAddress: PARTY_ADDR }]));
  return Number(out[handle as `0x${string}`]);
}

/** Gets vote encryption ready during the clue rounds. */
export const pWarmVote = async (addr: string) => (await import("./zama")).warmEncryption(addr, PARTY_ADDR);

/** Encrypts the chosen seat in the browser; the choice itself never leaves this device. */
export async function pVote(s: Signer, id: bigint, seat: number, step?: TxStep, encryptor?: string) {
  const addr = await s.getAddress();
  // `encryptor` lets practice bots share one SDK (and its WASM worker); the ciphertext is still bound to `addr`.
  const enc = await (await getZama(encryptor ?? addr)).encrypt({ values: [{ type: "euint8", value: BigInt(seat) }], contractAddress: PARTY_ADDR, userAddress: addr as `0x${string}` });
  return send(call(partyW(s), "vote", id, enc.encryptedValues[0], enc.inputProof), step);
}

/** Each reveal step: fetch the public decryption with its KMS proof, and let the contract verify it. */
async function verified(s: Signer, id: bigint, handlesFn: string, finalizeFn: string, step?: TxStep) {
  const addr = await s.getAddress();
  const handles: string[] = [...(await partyRead().getFunction(handlesFn)(id))];
  const res = await retryDecrypt(async () => (await getZama(addr)).decryption.decryptPublicValues(handles as `0x${string}`[]));
  return send(call(partyW(s), finalizeFn, id, res.abiEncodedClearValues, res.decryptionProof), step);
}
export const pFinalizeTally = (s: Signer, id: bigint, step?: TxStep) => verified(s, id, "tallyHandles", "finalizeTally", step);
export const pFinalizeRole = (s: Signer, id: bigint, step?: TxStep) => verified(s, id, "roleHandle", "finalizeRole", step);
export const pFinalizeGame = (s: Signer, id: bigint, step?: TxStep) => verified(s, id, "finalHandles", "finalizeGame", step);

const LOG_PAGE = 45_000;
export async function partyLogs(filter: DeferredTopicFilter) {
  const g = partyRead();
  const latest = await readProvider.getBlockNumber();
  const ranges: [number, number][] = [];
  for (let from = PARTY_DEPLOY_BLOCK || Math.max(0, latest - LOG_PAGE); from <= latest; from += LOG_PAGE) ranges.push([from, Math.min(from + LOG_PAGE - 1, latest)]);
  return (await inBatches(ranges, ([f, t]) => withRetry(() => g.queryFilter(filter, f, t)))).flat();
}

export async function openParties(limit = 12): Promise<PRoom[]> {
  const next: bigint = await partyRead().nextRoomId();
  const ids: bigint[] = [];
  for (let i = next - 1n; i >= 1n && ids.length < limit * 3; i--) ids.push(i);
  const rooms = await Promise.all(ids.map(getPartyRoom));
  return rooms.filter((r) => r.phase === "Lobby" && r.lobbyDeadline * 1000 > Date.now()).slice(0, limit);
}

export async function myParties(addr: string): Promise<bigint[]> {
  const logs = await partyLogs(partyRead().filters.PlayerJoined(null, null, addr));
  return [...new Set(logs.map((l) => ("args" in l ? (l.args[0] as bigint) : 0n)))].filter(Boolean).reverse();
}

/** Seats the player in the fullest open room with this stake and size, or opens one. */
export async function partyQuickMatch(s: Signer, stake: bigint, size: number, step?: (label: string) => TxStep): Promise<bigint> {
  const me = (await s.getAddress()).toLowerCase();
  const soon = Date.now() / 1000 + 120;
  const fit = (await openParties(30))
    .filter((r) => r.stake === stake && r.maxPlayers === size && r.joined < r.maxPlayers && r.lobbyDeadline > soon && !r.players.some((p) => p.toLowerCase() === me))
    .sort((a, b) => b.joined - a.joined || Number(a.id - b.id))[0];
  await partyAllowance(s, stake, step?.(`Approve ${PARTY_SYM}`));
  if (fit) { await pJoin(s, fit.id, step?.(`Join room #${fit.id}`)); return fit.id; }
  const id = await createParty(s, stake, size, step?.("Open a new room"));
  await pJoin(s, id, step?.("Take your seat"));
  return id;
}
