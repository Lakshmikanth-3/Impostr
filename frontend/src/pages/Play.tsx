import { useProfiles } from "../lib/hooks";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Avatar } from "../components/Avatar";
import { CHARACTER_NAMES, KINDS, type Kind } from "../lib/characters";
import type { Profile } from "../lib/profiles";
import { ErrorBox, TxStatus, type TxState } from "../components/ui";
import { useWallet } from "../lib/wallet";
import { CUSDT, QUICK_AVAILABLE, SYM, isDeployed } from "../lib/config";
import { PartyPlay } from "./PartyPlay";
import { createRoom, ensureAllowance, friendlyError, getRoom, joinRoom, myRoomIds, openRoomIds, quickMatch, tokenBalance, type Room } from "../lib/game";
import { fmt, toUnits } from "../lib/format";
import { NAME_RE, profilesOnline, saveProfile } from "../lib/profiles";

const PRESETS = ["5", "10", "25", "50"];

export function NeedWallet({ children, title = "CONNECT YOUR WALLET TO PLAY" }: { children: React.ReactNode; title?: string }) {
  const w = useWallet();
  if (!isDeployed()) return <div className="wrap" style={{ padding: "32px 24px" }}><div className="err"><b>The game contracts are not configured.</b> Set VITE_PARTY_GAME_ADDRESS and the other addresses in frontend/.env. Meanwhile, <Link to="/demo">try the demo</Link>.</div></div>;
  if (!w.address) return (
    <div className="wrap stack" style={{ padding: "48px 24px", alignItems: "center", textAlign: "center" }}>
      <h1 style={{ fontSize: 44 }}>{title}</h1>
      <ol className="stack" style={{ margin: 0, padding: 0, listStyle: "none", gap: 8, textAlign: "left", maxWidth: 560 }}>
        <li><b>1. Get a wallet.</b> <a href="https://metamask.io/download/" target="_blank" rel="noreferrer">Install MetaMask</a> (free browser extension).</li>
        <li><b>2. Get free Sepolia ETH</b> for gas from a faucet, such as <a href="https://cloud.google.com/application/web3/faucet/ethereum/sepolia" target="_blank" rel="noreferrer">Google's Sepolia faucet</a>.</li>
        <li><b>3. Connect here</b>, then press Play. The app gives you free test {CUSDT}. No real money is used.</li>
      </ol>
      <div className="row" style={{ justifyContent: "center" }}>
        {w.hasWallet ? <button className="btn" onClick={() => w.connect().catch(() => {})}>Connect wallet</button> : <a className="btn" href="https://metamask.io/download/" target="_blank" rel="noreferrer">Install MetaMask</a>}
        <Link className="btn ghost" to="/demo">Try the demo instead</Link>
      </div>
    </div>
  );
  if (!w.onSepolia) return (
    <div className="wrap stack" style={{ padding: "48px 24px", alignItems: "center", textAlign: "center" }}>
      <h1 style={{ fontSize: 44 }}>WRONG NETWORK</h1>
      <p style={{ margin: 0 }}>Impostr Yield runs on the Sepolia testnet.</p>
      <button className="btn" onClick={() => w.switchToSepolia().catch(() => {})}>Switch to Sepolia</button>
    </div>
  );
  return <>{children}</>;
}

function PlayerSetup() {
  const w = useWallet();
  const me = useProfiles([w.address!])[w.address!.toLowerCase()];
  // Re-mount the form once the saved profile arrives, so it starts from those values.
  return <PlayerSetupForm key={me ? `${me.name}:${me.kind}` : "new"} me={me} />;
}

function PlayerSetupForm({ me }: { me?: Profile }) {
  const w = useWallet();
  const [name, setName] = useState(me?.name ?? "");
  const [kind, setKind] = useState<Kind>(me?.kind ?? "detective");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [saved, setSaved] = useState(false);

  const save = async () => {
    setErr(undefined); setBusy(true);
    try { await saveProfile(await w.getSigner(), name.trim(), kind); setSaved(true); }
    catch (e) { setErr(friendlyError(e)); } finally { setBusy(false); }
  };

  return (
    <div className="panel stack" style={{ background: "var(--lilac)" }}>
      <h2 className="tag">YOUR PLAYER</h2>
      <div className="row"><label htmlFor="nm">Name</label><input id="nm" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="2–16 characters" /></div>
      <div className="grid" style={{ "--min": "90px", gap: 10 } as React.CSSProperties} role="radiogroup" aria-label="Character">
        {KINDS.map((k) => (
          <button key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className="seat" style={{ cursor: "pointer", font: "inherit", background: kind === k ? "var(--butter)" : "var(--paper)", outline: kind === k ? "3px solid var(--violet)" : "none", boxShadow: kind === k ? "4px 4px 0 var(--ink)" : "none" }}>
            <span className="avatar" style={{ width: "100%", aspectRatio: "1" }}><Avatar kind={k} size="100%" /></span>
            <span className="small" style={{ fontWeight: 700 }}>{CHARACTER_NAMES[k]}</span>
          </button>
        ))}
      </div>
      <span className="small">Just for looks: your character never changes your chances. Saving asks your wallet to sign a message (free, no transaction).</span>
      {!profilesOnline() && <span className="small"><b>Profile storage is offline</b>, so everyone sees the character picked from your address: {me?.name}.</span>}
      <div className="row"><button className="btn" disabled={busy || !profilesOnline() || !NAME_RE.test(name.trim())} onClick={save}>{busy ? "Signing…" : "Save player"}</button>{saved && <b>Saved ✓</b>}</div>
      <ErrorBox error={err} />
    </div>
  );
}

function QuickMatch() {
  const w = useWallet();
  const nav = useNavigate();
  const [stake, setStake] = useState("10");
  const [tx, setTx] = useState<TxState>(null);
  const [err, setErr] = useState<string>();
  const go = async () => {
    setErr(undefined);
    try {
      const s = await w.getSigner();
      const amt = toUnits(stake);
      if ((await tokenBalance(w.address!)) < amt) throw new Error(`Not enough ${SYM}. Get free test tokens on your Wallet page first.`);
      const id = await quickMatch(s, amt, (label) => (st, h) => setTx({ s: st, hash: h, label }));
      nav(`/room/${id}`);
    } catch (e) { setErr(friendlyError(e)); setTx(null); }
  };
  return (
    <div className="panel stack" style={{ background: "var(--butter)" }}>
      <h2 className="tag">QUICK MATCH</h2>
      <span>Play with anyone, anywhere. We seat you in the fullest open room at your stake, so the game starts sooner. If there isn't one, we open a new room for others to find.</span>
      <div className="row">{PRESETS.map((p) => <button key={p} className={"btn " + (stake === p ? "" : "ghost")} onClick={() => setStake(p)}>{p} {SYM}</button>)}</div>
      <div><button className="btn" onClick={go} disabled={!!tx && tx.s !== "done"}>Find me a game</button></div>
      <TxStatus tx={tx} />
      <ErrorBox error={err} />
    </div>
  );
}

function CreateRoom() {
  const w = useWallet();
  const nav = useNavigate();
  const [stake, setStake] = useState("10");
  const [bal, setBal] = useState<bigint>();
  const [tx, setTx] = useState<TxState>(null);
  const [err, setErr] = useState<string>();
  useEffect(() => { tokenBalance(w.address!).then(setBal).catch(() => {}); }, [w.address]);

  const go = async () => {
    setErr(undefined);
    try {
      const s = await w.getSigner();
      const amt = toUnits(stake);
      if (amt <= 0n) throw new Error("Pick a stake above zero.");
      if (bal !== undefined && bal < amt) throw new Error(`Not enough ${SYM}. Get test tokens from the faucet on your wallet page.`);
      await ensureAllowance(s, amt, (st, h) => setTx({ s: st, hash: h, label: `Approve ${SYM}` }));
      const id = await createRoom(s, amt, (st, h) => setTx({ s: st, hash: h, label: "Create room" }));
      await joinRoom(s, id, (st, h) => setTx({ s: st, hash: h, label: "Take your seat" }));
      nav(`/room/${id}`);
    } catch (e) { setErr(friendlyError(e)); setTx(null); }
  };

  return (
    <div className="panel stack" style={{ background: "var(--sky)" }}>
      <h2 className="tag">CREATE A ROOM · PLAY WITH FRIENDS</h2>
      <span>Everyone at the table puts in the same stake. You get it back when the game ends.</span>
      <div className="row">{PRESETS.map((p) => <button key={p} className={"btn " + (stake === p ? "" : "ghost")} onClick={() => setStake(p)}>{p} {SYM}</button>)}
        <input aria-label="Custom stake" style={{ width: 110 }} value={stake} onChange={(e) => setStake(e.target.value.replace(/[^0-9.]/g, ""))} /></div>
      <span className="small">Your {SYM}: <b>{bal === undefined ? "…" : fmt(bal)}</b> · <Link to="/wallet">get test tokens</Link></span>
      <span className="small">Three steps in your wallet: approve {SYM} → create the room → take your seat. Then send your friends the room link from the lobby.</span>
      <div><button className="btn" onClick={go} disabled={!!tx && tx.s !== "done"}>Create room</button></div>
      <TxStatus tx={tx} />
      <ErrorBox error={err} />
    </div>
  );
}

function RoomRow({ r }: { r: Room }) {
  return (
    <Link to={`/room/${r.id}`} className="txs" style={{ textDecoration: "none", justifyContent: "space-between", background: "var(--paper)" }}>
      <b className="display">ROOM #{r.id.toString()}</b>
      <span>{fmt(r.stake)} {SYM} · {r.joined}/4 seated · {r.phase}</span>
    </Link>
  );
}

function JoinRoom() {
  const nav = useNavigate();
  const w = useWallet();
  const [id, setId] = useState("");
  const [open, setOpen] = useState<Room[]>();
  const [mine, setMine] = useState<Room[]>();
  const load = useCallback(async () => {
    const [o, m] = await Promise.all([openRoomIds(), myRoomIds(w.address!)]);
    setOpen(await Promise.all(o.map(getRoom)));
    setMine(await Promise.all(m.slice(0, 10).map(getRoom)));
  }, [w.address]);
  useEffect(() => {
    const run = () => load().catch(() => { setOpen((o) => o ?? []); setMine((m) => m ?? []); });
    run();
    const t = setInterval(run, 10000); // new rooms from players anywhere show up without a reload
    return () => clearInterval(t);
  }, [load]);

  return (
    <div className="panel stack" style={{ background: "var(--mint)" }}>
      <h2 className="tag">JOIN A ROOM</h2>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (/^\d+$/.test(id)) nav(`/room/${id}`); }}>
        <label htmlFor="rid">Room number</label><input id="rid" inputMode="numeric" style={{ width: 120 }} value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ""))} />
        <button className="btn" disabled={!id}>Open room</button>
      </form>
      <b>Open rooms <span className="small muted">(updates every 10 s)</span></b>
      {open === undefined ? <span>Loading…</span> : open.length ? open.map((r) => <RoomRow key={r.id.toString()} r={r} />) : <span className="small">No open rooms right now. Create one and share the room number.</span>}
      <b>My games</b>
      {mine === undefined ? <span>Loading…</span> : mine.length ? mine.map((r) => <RoomRow key={r.id.toString()} r={r} />) : <span className="small">You haven't joined any rooms yet.</span>}
    </div>
  );
}

export function Play() {
  return (
    <NeedWallet>
      <div className="wrap stack" style={{ padding: "32px 24px", gap: 24 }}>
        <PlayerSetup />
        <PartyPlay />
        {QUICK_AVAILABLE && <>
          <h2 className="tag" style={{ alignSelf: "flex-start" }}>QUICK 4-PLAYER GAME · REAL AAVE YIELD</h2>
          <span className="small" style={{ marginTop: -14 }}>Exactly 4 real players, one clue round and one vote, about 5 minutes. Stakes are Aave's test {SYM}, lent to Aave V3 on Sepolia, and the winners share the real interest. It is small over a short round, so payouts show 6 decimals. Get test {SYM} on the <Link to="/wallet">Wallet page</Link>.</span>
          <QuickMatch />
          <div className="grid" style={{ "--min": "420px" } as React.CSSProperties}><CreateRoom /><JoinRoom /></div>
        </>}
      </div>
    </NeedWallet>
  );
}
