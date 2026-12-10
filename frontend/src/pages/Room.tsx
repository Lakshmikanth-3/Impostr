import { SYM } from "../lib/config";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Avatar } from "../components/Avatar";
import { ErrorBox, TxStatus, useProfiles, type TxState } from "../components/ui";
import { Reveal } from "../components/Reveal";
import { NeedWallet } from "./Play";
import { clueError } from "./Demo";
import { useWallet } from "../lib/wallet";
import { cancelRoom, decryptMyCard, ensureAllowance, finalizeReveal, friendlyError, gameRead, getRoom, joinRoom, queryAll, requestReveal, seatOf, skipClue, submitClue, vote, type Room as R, type TxStep } from "../lib/game";
import { fallbackProfile, type Profile } from "../lib/profiles";
import { IMPOSTER_CARD, wordAt } from "../lib/words";
import { fmt, ZERO } from "../lib/format";

export function useNow() {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(t); }, []);
  return now;
}
export const left = (deadline: number, now: number) => { const s = Math.max(0, Math.floor(deadline - now)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** Runs one contract action with status + friendly errors. */
export function useAction(reload: () => void) {
  const [tx, setTx] = useState<TxState>(null);
  const [err, setErr] = useState<string>();
  const run = async (label: string, fn: (step: TxStep) => Promise<unknown>) => {
    setErr(undefined);
    try { await fn((s, h) => setTx({ s, hash: h, label })); reload(); }
    catch (e) { setErr(friendlyError(e)); setTx(null); }
  };
  return { tx, err, run, busy: !!tx && tx.s !== "done" };
}

function ShareRoom({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  const url = `${location.origin}${location.pathname}#/room/${id}`;
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked: the link is shown anyway */ } };
  return (
    <div className="panel flat row" style={{ padding: 12, gap: 10 }}>
      <b>Invite friends:</b><code style={{ wordBreak: "break-all", flex: "1 1 220px" }}>{url}</code>
      <button className="btn" onClick={copy}>{copied ? "Copied ✓" : "Copy link"}</button>
    </div>
  );
}

function Seats({ room, profiles, me, highlight }: { room: R; profiles: Profile[]; me: number; highlight?: (i: number) => string | undefined }) {
  return (
    <div className="grid" style={{ "--min": "150px" } as React.CSSProperties}>
      {[0, 1, 2, 3].map((i) => {
        const empty = room.players[i] === ZERO || i >= room.joined;
        if (empty) return <div key={i} className="seat empty" style={{ minHeight: 200, justifyContent: "center" }}><b className="display" style={{ fontSize: 22 }}>SEAT {i + 1}</b><span className="small">Waiting for a player…</span></div>;
        const p = profiles[i];
        const note = highlight?.(i);
        return (
          <div key={i} className={"seat" + (room.phase === "Clues" && room.clueTurn === i ? " turn" : "")}>
            <span className="avatar" style={{ width: "100%", aspectRatio: "1" }}><Avatar kind={p.kind} size="100%" /></span>
            <b className="display" style={{ fontSize: 19 }}>{p.name}{i === me ? " (you)" : ""}</b>
            {note && <span className="small" style={{ fontWeight: 700 }}>{note}</span>}
          </div>
        );
      })}
    </div>
  );
}

/** The decrypted card is held in component state only: never persisted, logged or put in a URL. */
export function SecretCard({ roomId, decrypt = decryptMyCard }: { roomId: bigint; decrypt?: typeof decryptMyCard }) {
  const w = useWallet();
  const [state, setState] = useState<"ready" | "unlocking" | "open">("ready");
  const [card, setCard] = useState<number>();
  const [err, setErr] = useState<string>();
  const open = async () => {
    setErr(undefined); setState("unlocking");
    try { setCard(await decrypt(await w.getSigner(), roomId)); setState("open"); }
    catch (e) { setErr(friendlyError(e)); setState("ready"); }
  };
  const imp = card === IMPOSTER_CARD;
  return (
    <div className="panel stack" style={{ alignItems: "center", textAlign: "center", background: state === "open" ? (imp ? "var(--pink)" : "var(--mint)") : state === "unlocking" ? "var(--butter)" : "var(--lilac)" }}>
      <h2 style={{ fontSize: 26 }}>{state === "ready" ? "YOUR SECRET IS READY" : state === "unlocking" ? "UNLOCKING YOUR SECRET…" : imp ? "YOU ARE THE IMPOSTER!" : "YOUR SECRET WORD IS:"}</h2>
      {state !== "open" ? (
        <div className="card sealed">{state === "ready" ? <span className="lock" style={{ animation: "wiggle 1.2s ease-in-out infinite" }}><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#1D1B3A" strokeWidth="2.2" aria-hidden><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg></span> : <span className="spin" />}</div>
      ) : (
        <div className="card pop" style={{ background: "var(--paper)" }}>
          <span className="display" style={{ fontSize: imp ? 30 : 40, color: imp ? "#C4262C" : undefined }}>{imp ? "IMPOSTER" : wordAt(card!)}</span>
          <span className="small">{imp ? "Blend in. Nobody else knows." : "Give clues without saying it."}</span>
        </div>
      )}
      {state === "ready" && <button className="btn" onClick={open}>Reveal my card</button>}
      {state === "unlocking" && <span className="small">Sign the request in your wallet. Only you can open this card.</span>}
      {state === "open" && <button className="btn ghost" onClick={() => { setCard(undefined); setState("ready"); }}>Hide card</button>}
      <ErrorBox error={err} onRetry={open} />
    </div>
  );
}

export function Room() {
  const { id: idStr } = useParams();
  const id = BigInt(idStr ?? "0");
  const w = useWallet();
  const now = useNow();
  const [room, setRoom] = useState<R>();
  const [loadErr, setLoadErr] = useState<string>();
  const [settleTx, setSettleTx] = useState<string>();
  const [yieldPer, setYieldPer] = useState<bigint>(0n);
  const [clue, setClue] = useState("");
  const [pick, setPick] = useState<number>();
  const [confirm, setConfirm] = useState(false);

  const reload = useCallback(() => { getRoom(id).then((r) => { setRoom(r); setLoadErr(undefined); }).catch((e) => setLoadErr(friendlyError(e))); }, [id]);
  useEffect(() => { reload(); const t = setInterval(reload, 5000); return () => clearInterval(t); }, [reload]);
  useEffect(() => {
    if (room?.phase !== "Settled" || settleTx) return;
    const g = gameRead();
    queryAll(g.filters.Settled(id)).then((l) => { const e = l[0] as unknown as { transactionHash: string; args: unknown[] }; if (e) { setSettleTx(e.transactionHash); setYieldPer(e.args[4] as bigint); } }).catch(() => {});
  }, [room?.phase, id, settleTx]);

  const act = useAction(reload);
  const raw = useProfiles(room ? room.players.filter((p) => p !== ZERO) : []);
  if (loadErr) return <div className="wrap" style={{ padding: 32 }}><ErrorBox error={loadErr} onRetry={reload} /></div>;
  if (!room) return <div className="wrap" style={{ padding: 32 }}><span className="spin" style={{ display: "inline-block", borderColor: "var(--lilac)", borderTopColor: "var(--ink)" }} /> Loading room…</div>;
  if (room.phase === "None") return <div className="wrap stack" style={{ padding: 32 }}><h1>ROOM #{idStr} DOESN'T EXIST</h1><Link to="/play">Back to Play</Link></div>;

  const profiles = room.players.map((a) => raw[a.toLowerCase()] ?? fallbackProfile(a));
  const me = seatOf(room, w.address);
  const sign = async () => w.getSigner();

  return (
    <div className="wrap stack" style={{ padding: "28px 24px", gap: 24 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1 className="tag">ROOM #{idStr}</h1>
        <span className="row"><span className="chip">Stake {fmt(room.stake)} {SYM}</span><span className="chip" style={{ background: "var(--butter)" }}>{room.phase.toUpperCase()}</span></span>
      </div>

      {room.phase === "Lobby" && (
        <section className="panel stack" style={{ background: "var(--sky)" }}>
          <h2 style={{ fontSize: 30 }}>{room.joined}/4 PLAYERS SEATED</h2>
          <Seats room={room} profiles={profiles} me={me} highlight={(i) => (i < room.joined ? "✓ STAKED" : undefined)} />
          {now < room.lobbyDeadline && <ShareRoom id={idStr!} />}
          {now < room.lobbyDeadline ? <span>Room closes in <b>{left(room.lobbyDeadline, now)}</b> if it doesn't fill. Share the room number <b>#{idStr}</b> with friends.</span>
            : <span>The room didn't fill in time. Anyone can cancel it and everyone who joined gets their stake back.</span>}
          <div className="row">
            {me < 0 && now < room.lobbyDeadline && <button className="btn" disabled={act.busy} onClick={() => act.run("Take a seat", async (st) => { const s = await sign(); await ensureAllowance(s, room.stake, st); await joinRoom(s, id, st); })}>Join for {fmt(room.stake)} {SYM}</button>}
            {now >= room.lobbyDeadline && <button className="btn warn" disabled={act.busy} onClick={() => act.run("Cancel room", async (st) => cancelRoom(await sign(), id, st))}>Cancel room & refund</button>}
          </div>
        </section>
      )}

      {room.phase === "Clues" || room.phase === "Voting" ? (
        <div className="grid" style={{ "--min": "320px", alignItems: "start" } as React.CSSProperties}>
          <div className="stack" style={{ gridColumn: "span 2", minWidth: 0 }}>
            <section className="panel stack" style={{ background: room.phase === "Clues" ? "var(--butter)" : "var(--pink)" }}>
              <h2 style={{ fontSize: 30 }}>{room.phase === "Clues" ? `CLUES · ${profiles[room.clueTurn]?.name.toUpperCase()}'S TURN` : `VOTING · ${room.votes}/4 SEALED`}</h2>
              <Seats room={room} profiles={profiles} me={me} highlight={(i) => room.phase === "Clues" ? (room.clues[i] ? `“${room.clues[i]}”` : i < room.clueTurn ? "(skipped)" : i === room.clueTurn ? "thinking…" : "") : `“${room.clues[i] || "—"}” · ${room.hasVoted[i] ? "✓ voted" : "…"}`} />
              <span>Time left: <b>{left(room.phase === "Clues" ? room.clueDeadline : room.voteDeadline, now)}</b></span>
              {room.phase === "Clues" && me === room.clueTurn && (
                <form className="row" onSubmit={(e) => { e.preventDefault(); act.run("Submit clue", async (st) => submitClue(await sign(), id, clue.trim(), st)).then(() => setClue("")); }}>
                  <label htmlFor="clue">Your clue</label><input id="clue" value={clue} maxLength={24} onChange={(e) => setClue(e.target.value)} placeholder="One word" />
                  <button className="btn" disabled={act.busy || !clue.trim() || !!clueError(clue) || new TextEncoder().encode(clue.trim()).length > 24}>Submit clue</button>
                  {clueError(clue) && <b role="alert" style={{ color: "#C4262C", flexBasis: "100%" }}>{clueError(clue)}</b>}
                  <span className="small" style={{ flexBasis: "100%" }}>One word. Don't say the secret word itself.</span>
                </form>
              )}
              {room.phase === "Clues" && now >= room.clueDeadline && <button className="btn ghost" disabled={act.busy} onClick={() => act.run("Skip missing clues", async (st) => skipClue(await sign(), id, st))}>Time's up: skip missing clues</button>}
              {room.phase === "Voting" && me >= 0 && !room.hasVoted[me] && now < room.voteDeadline && (
                <div className="stack" style={{ gap: 10 }}>
                  <b>Who is the imposter?</b>
                  <div className="row">{profiles.map((p, i) => i !== me && <button key={i} className={"btn " + (pick === i ? "" : "ghost")} onClick={() => { setPick(i); setConfirm(true); }}>{p.name}</button>)}</div>
                  {confirm && pick !== undefined && (
                    <div className="panel flat row" style={{ padding: 14 }}>
                      <span className="avatar" style={{ width: 56, height: 56 }}><Avatar kind={profiles[pick].kind} size="100%" /></span>
                      <span style={{ flex: "1 1 200px" }}>You picked <b>{profiles[pick].name}</b>. Seal this vote? You can't change it after. It's encrypted in your browser, so nobody will ever see who you chose.</span>
                      <button className="btn" disabled={act.busy} onClick={() => act.run("Seal vote", async (st) => vote(await sign(), id, pick, st)).then(() => setConfirm(false))}>Seal your vote</button>
                      <button className="btn ghost" onClick={() => setConfirm(false)}>Change pick</button>
                    </div>
                  )}
                </div>
              )}
              {room.phase === "Voting" && me >= 0 && room.hasVoted[me] && <b className="display" style={{ fontSize: 24, color: "#C4262C" }}>YOUR VOTE IS SEALED.</b>}
              {room.phase === "Voting" && (room.votes === 4 || now >= room.voteDeadline) && <div><button className="btn" disabled={act.busy} onClick={() => act.run("Start the reveal", async (st) => requestReveal(await sign(), id, st))}>Start the reveal</button></div>}
            </section>
          </div>
          {me >= 0 ? <SecretCard roomId={id} /> : <div className="panel">You're watching this room. Only the four seated players have cards.</div>}
        </div>
      ) : null}

      {room.phase === "Revealing" && (
        <section className="panel stack" style={{ background: "var(--butter)", alignItems: "center", textAlign: "center" }}>
          <h2 style={{ fontSize: 36 }}>THE VOTES ARE IN</h2>
          <span>The contract has marked the result as ready to open. One more step fetches the decryption proof and lets the contract verify it. No result is shown until that check passes.</span>
          <button className="btn" disabled={act.busy} onClick={() => act.run("Verify & settle", async (st) => finalizeReveal(await sign(), id, st))}>Verify the result</button>
        </section>
      )}

      {room.phase === "Settled" && (
        <section className="panel" style={{ background: "var(--paper)" }}>
          <Reveal d={{ players: profiles, imposter: room.revealedImposter, word: room.revealedWord, votes: room.revealedVotes, crewWon: room.crewWon, stake: room.stake, yieldPerWinner: yieldPer, tx: settleTx, me }} />
        </section>
      )}

      {room.phase === "Cancelled" && <section className="panel stack"><h2>ROOM CANCELLED</h2><span>It didn't fill in time. Everyone who joined got their stake back.</span><Link className="btn" to="/play" style={{ alignSelf: "flex-start" }}>Back to Play</Link></section>}

      <TxStatus tx={act.tx} />
      <ErrorBox error={act.err} />
    </div>
  );
}

export const RoomPage = () => <NeedWallet><Room /></NeedWallet>;
