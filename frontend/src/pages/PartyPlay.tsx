import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ErrorBox, TxStatus, type TxState } from "../components/ui";
import { useWallet } from "../lib/wallet";
import { friendlyError } from "../lib/game";
import { MAIN_ADDR } from "../lib/config";
import { PARTY_SYM, createParty, getPartyRoom, myParties, openParties, pJoin, partyAllowance, partyQuickMatch, type PRoom } from "../lib/party";
import { startBotGame } from "../lib/bots";
import { PartyRules } from "./PartyRoom";
import { fmt, toUnits } from "../lib/format";
import { Contract } from "ethers";
import { readProvider } from "../lib/wallet";

const STAKES = ["5", "10", "25"];
const SIZES = [4, 5, 6, 7, 8, 9, 10];
const balanceOf = (a: string): Promise<bigint> => new Contract(MAIN_ADDR.token, ["function balanceOf(address) view returns (uint256)"], readProvider).balanceOf(a);

function PartyRow({ r }: { r: PRoom }) {
  return (
    <Link to={`/party/${r.id}`} className="txs" style={{ textDecoration: "none", justifyContent: "space-between", background: "var(--paper)" }}>
      <b className="display">PARTY #{r.id.toString()}</b>
      <span>{fmt(r.stake)} {PARTY_SYM} · {r.phase === "Lobby" ? `${r.joined}/${r.maxPlayers} seated` : `${r.joined} players`} · {r.phase}</span>
    </Link>
  );
}

/** The main game: the full party version for 4-10 players. */
export function PartyPlay() {
  const w = useWallet();
  const nav = useNavigate();
  const [size, setSize] = useState(4);
  const [stake, setStake] = useState("5");
  const [tx, setTx] = useState<TxState>(null);
  const [err, setErr] = useState<string>();
  const [open, setOpen] = useState<PRoom[]>();
  const [mine, setMine] = useState<PRoom[]>();
  const busy = !!tx && tx.s !== "done";

  const load = useCallback(async () => {
    const [o, m] = await Promise.all([openParties(), myParties(w.address!)]);
    setOpen(o);
    setMine(await Promise.all(m.slice(0, 10).map(getPartyRoom)));
  }, [w.address]);
  useEffect(() => {
    const run = () => load().catch(() => { setOpen((o) => o ?? []); setMine((m) => m ?? []); });
    run();
    const t = setInterval(run, 10000);
    return () => clearInterval(t);
  }, [load]);

  const check = async (amt: bigint) => {
    if ((await balanceOf(w.address!)) < amt) throw new Error(`Not enough ${PARTY_SYM}. Get free test tokens on your Wallet page first.`);
  };
  const step = (label: string) => (s: "wallet" | "pending" | "done", h?: string) => setTx({ s, hash: h, label });

  const quick = async () => {
    setErr(undefined);
    try { const amt = toUnits(stake); await check(amt); nav(`/party/${await partyQuickMatch(await w.getSigner(), amt, size, step)}`); }
    catch (e) { setErr(friendlyError(e)); setTx(null); }
  };
  const withBots = async () => {
    setErr(undefined);
    setTx({ s: "prep", label: "Getting the bots ready" });
    try {
      const amt = toUnits(stake);
      await check(amt);
      nav(`/party/${await startBotGame(await w.getSigner(), amt, size, step)}`);
    } catch (e) { setErr(friendlyError(e)); setTx(null); }
  };
  const create = async () => {
    setErr(undefined);
    try {
      const s = await w.getSigner(), amt = toUnits(stake);
      await check(amt);
      await partyAllowance(s, amt, step(`Approve ${PARTY_SYM}`));
      const id = await createParty(s, amt, size, step("Create room"));
      await pJoin(s, id, step("Take your seat"));
      nav(`/party/${id}`);
    } catch (e) { setErr(friendlyError(e)); setTx(null); }
  };

  return (
    <div className="grid" style={{ "--min": "420px" } as React.CSSProperties}>
      <div className="panel stack" style={{ background: "var(--butter)" }}>
        <h2 className="tag">PARTY GAME · 4–10 PLAYERS</h2>
        <span>The full imposter game: clue rounds, votes, players voted out one by one, and 2 imposters at big tables.</span>
        <b>How many players?</b>
        <div className="row">{SIZES.map((n) => <button key={n} className={"btn " + (size === n ? "" : "ghost")} onClick={() => setSize(n)} aria-pressed={size === n}>{n}</button>)}</div>
        <PartyRules n={size} />
        <b>Stake</b>
        <div className="row">{STAKES.map((p) => <button key={p} className={"btn " + (stake === p ? "" : "ghost")} onClick={() => setStake(p)}>{p} {PARTY_SYM}</button>)}</div>
        <div className="row">
          <button className="btn" onClick={withBots} disabled={busy}>▶ Play now with bots</button>
          <button className="btn ghost" onClick={quick} disabled={busy}>Find me a game</button>
          <button className="btn ghost" onClick={create} disabled={busy}>Create a room for friends</button>
        </div>
        <span className="small"><b>On your own?</b> "Play now with bots" fills the other {size - 1} seats with bots, so you never wait for players. It's a real game on Sepolia with real encryption. The first time, you send the bots a little test ETH for gas. Later games reuse it, with a small top-up every few games.</span>
        <span className="small">"Find me a game" seats you in the fullest open room with this size and stake, or opens one. A host can start early once 4 players are in.</span>
        <TxStatus tx={tx} />
        <ErrorBox error={err} />
      </div>
      <div className="panel stack" style={{ background: "var(--mint)" }}>
        <h2 className="tag">OPEN PARTY ROOMS</h2>
        {open === undefined ? <span>Loading…</span> : open.length ? open.map((r) => <PartyRow key={r.id.toString()} r={r} />) : <span className="small">No open rooms right now. Create one and share the link.</span>}
        <b>My party games</b>
        {mine === undefined ? <span>Loading…</span> : mine.length ? mine.map((r) => <PartyRow key={r.id.toString()} r={r} />) : <span className="small">You haven't joined a party game yet.</span>}
      </div>
    </div>
  );
}
