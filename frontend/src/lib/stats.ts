// Player stats, built only from public events of our game contracts on Sepolia. Never uses private balances.
import { Contract, type EventLog } from "ethers";
import { ADDR, DEPLOY_BLOCK, PARTY_ADDR, PARTY_DEPLOY_BLOCK, PAST_PARTY, PAST_QUICK, QUICK_AVAILABLE } from "./config";
import { inBatches, withRetry } from "./game";
import { readProvider } from "./wallet";

export type Stat = { address: string; games: number; crew: number; imp: number; wins: number };
export type Round = { players: string[]; imposters: number[]; crewWon: boolean };

/** Adds up wins per player, best first. */
export function tally(rounds: Round[]): Stat[] {
  const m = new Map<string, Stat>();
  for (const r of rounds) r.players.forEach((a, seat) => {
    const key = a.toLowerCase();
    const s = m.get(key) ?? { address: key, games: 0, crew: 0, imp: 0, wins: 0 };
    const isImp = r.imposters.includes(seat);
    s.games++;
    if (isImp && !r.crewWon) { s.imp++; s.wins++; }
    if (!isImp && r.crewWon) { s.crew++; s.wins++; }
    m.set(key, s);
  });
  return [...m.values()].sort((a, b) => b.wins - a.wins || b.wins / b.games - a.wins / a.games);
}

const NONE = 255; // "no second imposter" in the contract's events
const JOINED = "event PlayerJoined(uint256 indexed roomId, uint8 seat, address indexed player)";
const QUICK = "event Settled(uint256 indexed roomId, uint8 imposter1, uint8 wordIndex, bool crewWon, uint256 yieldPerWinner)";
// The payout's integer type changed between the two party contracts, which changes the event's signature.
const party = (int: string) => `event Settled(uint256 indexed roomId, uint8 imposter1, uint8 imposter2, uint8 wordIndex, bool crewWon, ${int} yieldPerWinner)`;

const PAGE = 45_000; // public RPCs cap eth_getLogs at 50,000 blocks

async function settledRounds(address: string, fromBlock: number, settled: string, latest: number): Promise<Round[]> {
  const c = new Contract(address, [JOINED, settled], readProvider);
  const pages: number[] = [];
  for (let from = fromBlock; from <= latest; from += PAGE) pages.push(from);
  const read = async (name: "PlayerJoined" | "Settled") =>
    (await inBatches(pages, (from) => withRetry(() => c.queryFilter(c.filters[name](), from, Math.min(from + PAGE - 1, latest))))).flat() as EventLog[];
  const ended = await read("Settled");
  if (!ended.length) return [];
  const joins = await read("PlayerJoined");
  return ended.map(({ args }) => ({
    players: joins.filter((j) => j.args.roomId === args.roomId).sort((a, b) => Number(a.args.seat) - Number(b.args.seat)).map((j) => j.args.player as string),
    imposters: [Number(args.imposter1), Number(args.toObject().imposter2 ?? NONE)].filter((s) => s !== NONE),
    crewWon: args.crewWon as boolean,
  }));
}

type Source = [address: string, fromBlock: number, settled: string];

export async function buildStats(): Promise<Stat[]> {
  const latest = await withRetry(() => readProvider.getBlockNumber());
  const sources: Source[] = [
    [PARTY_ADDR, PARTY_DEPLOY_BLOCK, party("uint64")],
    [PAST_PARTY.address, PAST_PARTY.block, party("uint256")],
  ];
  if (PAST_QUICK.address) sources.push([PAST_QUICK.address, PAST_QUICK.block, QUICK]);
  if (QUICK_AVAILABLE) sources.push([ADDR.game, DEPLOY_BLOCK, QUICK]);
  return tally((await inBatches(sources, (s) => settledRounds(...s, latest), 2)).flat());
}
