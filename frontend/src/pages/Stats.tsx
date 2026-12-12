import { useProfiles } from "../lib/hooks";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Avatar } from "../components/Avatar";
import { ErrorBox, TxStatus, type TxState } from "../components/ui";
import { NeedWallet } from "./Play";
import { useWallet } from "../lib/wallet";
import { decryptBalance, faucet, friendlyError, tokenBalance } from "../lib/game";
import { claimCusdt, cusdtBalance } from "../lib/party";
import { buildStats, type Stat } from "../lib/stats";
import { ADDR, CSYM, CUSDT, CUSDT_ADDR, ETHERSCAN, PARTY_ADDR, QUICK_AVAILABLE, SYM, isDeployed } from "../lib/config";
import { fmt, short } from "../lib/format";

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
          <p className="small" style={{ marginBottom: 0 }}>Every row comes from public Settled events of the <a href={`${ETHERSCAN}/address/${PARTY_ADDR}#events`} target="_blank" rel="noreferrer">game contract</a>, the quick game and our earlier deployments. Names and characters are chosen by players and are just for looks.</p>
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

/** One encrypted balance: hidden until its owner signs to decrypt it. */
function PrivateBalance({ symbol, read, children }: { symbol: string; read: () => Promise<bigint>; children?: React.ReactNode }) {
  const [value, setValue] = useState<bigint>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const open = async () => {
    setErr(undefined); setBusy(true);
    try { setValue(await read()); } catch (e) { setErr(friendlyError(e)); } finally { setBusy(false); }
  };
  return (
    <>
      <span className="display" style={{ fontSize: 44 }}>{value === undefined ? "•••••" : fmt(value)} <span style={{ fontSize: 24 }}>{symbol}</span></span>
      <div className="row">
        <button className="btn" disabled={busy} onClick={open}>{busy ? "Decrypting…" : "Decrypt my balance"}</button>
        {value !== undefined && <button className="btn ghost" onClick={() => setValue(undefined)}>Hide</button>}
        {children}
      </div>
      <ErrorBox error={err} />
    </>
  );
}

export function WalletPage() {
  const w = useWallet();
  const [link, setLink] = useState<bigint>();
  const [tx, setTx] = useState<TxState>(null);
  const [err, setErr] = useState<string>();
  const refresh = () => { if (w.address && QUICK_AVAILABLE) tokenBalance(w.address).then(setLink).catch(() => {}); };
  useEffect(() => { refresh(); }, [w.address]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn: () => Promise<unknown>) => { setErr(undefined); try { await fn(); refresh(); setTimeout(refresh, 4000); /* public RPCs can lag a block behind */ } catch (e) { setErr(friendlyError(e)); setTx(null); } };
  const step = (label: string) => (s: "wallet" | "pending" | "done", hash?: string) => setTx({ s, hash, label });
  const busy = !!tx && tx.s !== "done";
  return (
    <NeedWallet title="CONNECT YOUR WALLET TO SEE YOUR BALANCES">
      <div className="wrap stack" style={{ padding: "32px 24px", gap: 20 }}>
        <h1 className="tag">MY WALLET</h1>
        <div className="panel stack" style={{ background: "var(--lilac)" }}>
          <h2 style={{ fontSize: 28 }}>{CUSDT} · YOUR PRIVATE BALANCE</h2>
          <span>You stake {CUSDT} and you are paid in {CUSDT}. The balance is encrypted on-chain (ERC-7984), and only your wallet can decrypt it.</span>
          <PrivateBalance symbol={CUSDT} read={async () => cusdtBalance(await w.getSigner())}>
            <button className="btn ghost" disabled={busy} onClick={() => run(async () => claimCusdt(await w.getSigner(), step(`Get 1,000 test ${CUSDT}`)))}>Get 1,000 test <span className="sym">{CUSDT}</span></button>
          </PrivateBalance>
          <span className="small">Free test tokens with no value. Decrypt again after a game or a faucet claim to see the new balance.</span>
        </div>
        <TxStatus tx={tx} /><ErrorBox error={err} />
        {QUICK_AVAILABLE && (
          <details className="faq"><summary>Tokens for the quick game ({SYM})</summary>
            <div className="stack">
              <span>Public stake balance: <b>{link === undefined ? "…" : fmt(link)} {SYM}</b></span>
              <div><button className="btn" disabled={busy} onClick={() => run(async () => faucet(await w.getSigner(), step(`Get 1,000 test ${SYM}`)))}>Get 1,000 test {SYM}</button></div>
              <span>Private payouts:</span>
              <PrivateBalance symbol={CSYM} read={async () => decryptBalance(await w.getSigner(), ADDR.cToken)} />
            </div>
          </details>
        )}
        <span className="small">Contracts: <a href={`${ETHERSCAN}/address/${PARTY_ADDR}`} target="_blank" rel="noreferrer">game</a> · <a href={`${ETHERSCAN}/address/${CUSDT_ADDR}`} target="_blank" rel="noreferrer">{CUSDT}</a> · Need gas? Get Sepolia ETH from a public Sepolia faucet.</span>
      </div>
    </NeedWallet>
  );
}
