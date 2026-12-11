import { useProfiles } from "../lib/hooks";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Avatar } from "../components/Avatar";
import { ErrorBox, ModeSwitch, TxStatus, type TxState } from "../components/ui";
import { NeedWallet } from "./Play";
import { useWallet } from "../lib/wallet";
import { decryptMyCtusd, faucet, inBatches, withRetry, friendlyError, getRoom, settledRounds, tokenBalance } from "../lib/game";
import { ADDR, CSYM, ETHERSCAN, SYM, isDeployed } from "../lib/config";
import { fmt, short } from "../lib/format";

type Stat = { address: string; games: number; crew: number; imp: number; wins: number };

/** Built only from real Settled events on Sepolia. Never uses private balances. */
async function buildStats(): Promise<Stat[]> {
  const rounds = await settledRounds();
  const rooms = await inBatches(rounds, (r) => withRetry(() => getRoom(r.roomId)));
  const m = new Map<string, Stat>();
  rounds.forEach((r, k) => rooms[k].players.forEach((a, seat) => {
    const key = a.toLowerCase();
    const s = m.get(key) ?? { address: key, games: 0, crew: 0, imp: 0, wins: 0 };
    s.games++;
    const isImp = seat === r.imposterSeat;
    if (isImp && !r.crewWon) { s.imp++; s.wins++; }
    if (!isImp && r.crewWon) { s.crew++; s.wins++; }
    m.set(key, s);
  }));
  return [...m.values()].sort((a, b) => b.wins - a.wins || b.wins / b.games - a.wins / a.games);
}

function useStats() {
  const [stats, setStats] = useState<Stat[] | undefined>(() => (isDeployed() ? undefined : []));
  const [err, setErr] = useState<string>();
  const load = () => { setErr(undefined); buildStats().then(setStats).catch((e) => setErr(friendlyError(e))); };
  useEffect(() => { if (isDeployed()) buildStats().then(setStats).catch((e) => setErr(friendlyError(e))); }, []);
  return { stats, err, load };
}

export function Leaderboard() {
  const { stats, err, load } = useStats();
  const prof = useProfiles(stats?.slice(0, 50).map((s) => s.address) ?? []);
  return (
    <div className="wrap stack" style={{ padding: "32px 24px", gap: 20 }}>
      <h1 className="tag">LEADERBOARD</h1>
      <ErrorBox error={err} onRetry={load} />
      {stats === undefined && !err && <span>Reading settled rounds from Sepolia…</span>}
      {stats?.length === 0 && (
        <div className="panel stack" style={{ borderStyle: "dashed", alignItems: "center", textAlign: "center", boxShadow: "none" }}>
          <h2 style={{ fontSize: 28 }}>NO ROUNDS SETTLED YET</h2>
          <span>Rankings are built only from real Settled events on Sepolia. Play the first round to get on the board.</span>
          <Link className="btn" to="/play">Play now</Link>
        </div>
      )}
      {!!stats?.length && (
        <div className="panel" style={{ overflowX: "auto", maxWidth: "100%", minWidth: 0 }}>
          <table style={{ minWidth: 0 }}>
            <thead><tr><th>#</th><th>Player</th><th>Games</th><th>Crew wins</th><th>Imposter wins</th><th>Win rate</th></tr></thead>
            <tbody>{stats.slice(0, 50).map((s, i) => { const p = prof[s.address]; return (
              <tr key={s.address}><td><b>{i + 1}</b></td><td><span className="row" style={{ gap: 8, flexWrap: "nowrap" }}>{p && <span className="avatar" style={{ width: 34, height: 34, borderRadius: 8 }}><Avatar kind={p.kind} size="100%" /></span>}<b>{p?.name}</b> <a className="small muted" href={`${ETHERSCAN}/address/${s.address}`} target="_blank" rel="noreferrer" title="View on Etherscan">{short(s.address)} ↗</a></span></td><td>{s.games}</td><td>{s.crew}</td><td>{s.imp}</td><td>{Math.round((100 * s.wins) / s.games)}%</td></tr>); })}</tbody>
          </table>
          <p className="small" style={{ marginBottom: 0 }}>Every row comes from public Settled events of the <a href={`${ETHERSCAN}/address/${ADDR.game}#events`} target="_blank" rel="noreferrer">game contract</a>. Names and characters are chosen by players and are just for looks.</p>
        </div>
      )}
    </div>
  );
}

export function Profile() {
  const w = useWallet();
  const { stats } = useStats();
  const me = useProfiles(w.address ? [w.address] : [])[w.address?.toLowerCase() ?? ""];
  const s = stats?.find((x) => x.address === w.address?.toLowerCase());
  return (
    <NeedWallet title="CONNECT YOUR WALLET TO SEE YOUR PROFILE">
      <div className="wrap stack" style={{ padding: "32px 24px", gap: 20 }}>
        <div className="panel row" style={{ gap: 20 }}>
          {me && <span className="avatar" style={{ width: 110, height: 110 }}><Avatar kind={me.kind} size="100%" /></span>}
          <div className="stack" style={{ gap: 4, flex: "1 1 240px" }}>
            <h1 style={{ fontSize: 36 }}>{me?.name.toUpperCase()} · PROFILE</h1>
            <span className="small">{w.address}</span>
            <span className="small">{me?.verified ? "Profile signed by this wallet ✓" : "Character picked from your address."} <Link to="/play">Change name or character</Link></span>
          </div>
        </div>
        <div className="grid" style={{ "--min": "160px" } as React.CSSProperties}>
          {[["Games", s?.games], ["Crew wins", s?.crew], ["Imposter wins", s?.imp], ["Win rate", s ? `${Math.round((100 * s.wins) / s.games)}%` : undefined]].map(([k, v]) => (
            <div key={k as string} className="panel stack" style={{ gap: 2, textAlign: "center", background: "var(--butter)" }}><span className="display" style={{ fontSize: 40 }}>{stats === undefined ? "…" : (v ?? 0)}</span><span>{k}</span></div>
          ))}
        </div>
        {stats && !s && <span>No settled rounds yet. Stats appear after your first finished game.</span>}
        <div className="row small">{s && s.imp > 0 && <span className="chip" style={{ background: "var(--pink)" }}>🎭 Master of disguise</span>}{s && s.crew > 0 && <span className="chip" style={{ background: "var(--mint)" }}>🔍 Imposter hunter</span>}{s && s.games >= 5 && <span className="chip" style={{ background: "var(--sky)" }}>🎲 Regular</span>}</div>
      </div>
    </NeedWallet>
  );
}

export function WalletPage() {
  const w = useWallet();
  const [bal, setBal] = useState<bigint>();
  const [ct, setCt] = useState<bigint>();
  const [tx, setTx] = useState<TxState>(null);
  const [err, setErr] = useState<string>();
  const refresh = () => w.address && tokenBalance(w.address).then(setBal).catch(() => {});
  useEffect(() => { refresh(); }, [w.address]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn: () => Promise<unknown>) => { setErr(undefined); try { await fn(); refresh(); setTimeout(refresh, 4000); /* public RPCs can lag a block behind */ } catch (e) { setErr(friendlyError(e)); setTx(null); } };
  return (
    <NeedWallet title="CONNECT YOUR WALLET TO SEE YOUR BALANCES">
      <div className="wrap stack" style={{ padding: "32px 24px", gap: 20 }}>
        <h1 className="tag">MY WALLET</h1>
        <ModeSwitch />
        <div className="grid" style={{ "--min": "320px" } as React.CSSProperties}>
          <div className="panel stack" style={{ background: "var(--sky)" }}>
            <h2 style={{ fontSize: 28 }}>{SYM} · TEST STAKE TOKEN</h2>
            <span className="display" style={{ fontSize: 44 }}>{bal === undefined ? "…" : fmt(bal)}</span>
            <span className="small">Public balance. Free test tokens with no value.</span>
            <div><button className="btn" onClick={() => run(async () => faucet(await w.getSigner(), (s, h) => setTx({ s, hash: h, label: `Faucet: 1,000 ${SYM}` })))}>Get 1,000 test {SYM}</button></div>
          </div>
          <div className="panel stack" style={{ background: "var(--lilac)" }}>
            <h2 style={{ fontSize: 28 }}>{CSYM} · PRIVATE PAYOUTS</h2>
            <span className="display" style={{ fontSize: 44 }}>{ct === undefined ? "•••••" : fmt(ct)}</span>
            <span className="small">Your game payouts arrive here as an encrypted ERC-7984 balance. Only your wallet can decrypt it.</span>
            <div className="row"><button className="btn" onClick={() => run(async () => setCt(await decryptMyCtusd(await w.getSigner())))}>Decrypt my balance</button>{ct !== undefined && <button className="btn ghost" onClick={() => setCt(undefined)}>Hide</button>}</div>
          </div>
        </div>
        <span className="small">Contracts: <a href={`${ETHERSCAN}/address/${ADDR.game}`} target="_blank" rel="noreferrer">game</a> · <a href={`${ETHERSCAN}/address/${ADDR.token}`} target="_blank" rel="noreferrer">{SYM}</a> · <a href={`${ETHERSCAN}/address/${ADDR.cToken}`} target="_blank" rel="noreferrer">{CSYM}</a> · Need gas? Get Sepolia ETH from a public Sepolia faucet.</span>
        <TxStatus tx={tx} /><ErrorBox error={err} />
      </div>
    </NeedWallet>
  );
}
