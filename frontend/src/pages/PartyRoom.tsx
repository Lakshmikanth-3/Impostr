import { left, useAction, useNow, usePracticeBots, useProfiles } from "../lib/hooks";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Avatar } from "../components/Avatar";
import { ErrorBox, TxStatus } from "../components/ui";
import { NeedWallet } from "./Play";
import { MAX_CLUE_BYTES, clueBlock } from "../lib/clues";
import { SecretCard } from "./Room";
import { useWallet } from "../lib/wallet";
import { friendlyError } from "../lib/game";
import {
  NONE, getPartyRoom, impostersFor, pCancel, pClue, pDecryptMyCard, pFinalizeGame, pFinalizeRole,
  pFinalizeTally, pJoin, pRequestTally, pSkip, pStart, pVote, pWarmVote, prepareStake, partyLogs, partyRead, voteRoundsFor, type PRoom,
} from "../lib/party";
import { distinctCharacters, fallbackProfile, type Profile } from "../lib/profiles";
import { IMPOSTER_CARD, wordAt } from "../lib/words";
import { fmt, roomId, short, ZERO } from "../lib/format";
import { CUSDT, ETHERSCAN } from "../lib/config";

const PHASE_LABEL: Record<string, string> = {
  Lobby: "LOBBY", Clues: "CLUES", Voting: "VOTING", Tallying: "COUNTING VOTES", RoleReveal: "VOTED OUT",
  FinalReveal: "GAME OVER", Settled: "SETTLED", Cancelled: "CANCELLED",
};

/** The rules for a table size, in plain words. */
export function PartyRules({ n }: { n: number }) {
  const imps = impostersFor(n), votes = voteRoundsFor(n);
  return (
    <span className="small">
      <b>{n} players:</b> {imps} imposter{imps > 1 ? "s" : ""} · 2 clue rounds, then a vote{votes > 1 ? <> · up to {votes} votes, with 1 more clue round before each later vote</> : " · 1 vote decides the game"}.
      The most-voted player is out and only their role is revealed; a tie removes nobody. The crew wins by voting out every imposter.
    </span>
  );
}

function ShareLink({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  const url = `${location.origin}${location.pathname}#/party/${id}`;
  return (
    <div className="panel flat row" style={{ padding: 12, gap: 10 }}>
      <b>Invite friends:</b><code style={{ wordBreak: "break-all", flex: "1 1 220px" }}>{url}</code>
      <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* link shown anyway */ } }}>{copied ? "Copied ✓" : "Copy link"}</button>
    </div>
  );
}

export function PartyRoom() {
  const { id: idStr } = useParams();
  const id = useMemo(() => roomId(idStr), [idStr]);
  const w = useWallet();
  const now = useNow();
  const [room, setRoom] = useState<PRoom>();
  const [loadErr, setLoadErr] = useState<string>();
  const [roles, setRoles] = useState<Record<number, boolean>>({});
  const [settled, setSettled] = useState<{ tx: string; perWinner: bigint }>();
  const [clue, setClue] = useState("");
  const [sentClue, setSentClue] = useState(-1); // rounds already played here, so the form hides before the next read
  const [sentVote, setSentVote] = useState(-1);
  const [myCard, setMyCard] = useState<number>(); // set once you open your card; never stored
  const [pick, setPick] = useState<number>();

  const reload = useCallback(() => {
    getPartyRoom(id).then((r) => { setRoom(r); setLoadErr(undefined); }).catch((e) => setLoadErr(friendlyError(e)));
  }, [id]);
  useEffect(() => { reload(); const t = setInterval(reload, 3000); return () => clearInterval(t); }, [reload]);
  // Roles of voted-out players come from the public Eliminated events (each one checked with a KMS proof).
  useEffect(() => {
    if (!room || room.voteRound === 0) return;
    partyLogs(partyRead().filters.Eliminated(id)).then((logs) => {
      const m: Record<number, boolean> = {};
      for (const l of logs) { const a = (l as unknown as { args: unknown[] }).args; m[Number(a[1])] = a[2] as boolean; }
      setRoles(m);
    }).catch(() => {});
  }, [id, room?.voteRound, room?.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (room?.phase !== "Settled" || settled) return;
    partyLogs(partyRead().filters.Settled(id)).then((l) => {
      const e = l[0] as unknown as { transactionHash: string; args: unknown[] };
      if (e) setSettled({ tx: e.transactionHash, perWinner: e.args[5] as bigint });
    }).catch(() => {});
  }, [room?.phase, id, settled]);

  const act = useAction(reload);
  const bots = usePracticeBots(id, reload);
  const { clearErr } = act;
  useEffect(() => { clearErr(); }, [room?.phase, room?.voteRound]); // eslint-disable-line react-hooks/exhaustive-deps
  // In a bot room everyone shares the host bot's SDK, so the encryption keys load once. It all runs in this page.
  const encryptor = bots.active ? bots.seats[0] : w.address;
  const seated = !!room?.players.some((p) => p.toLowerCase() === w.address?.toLowerCase());
  const cluesOn = room?.phase === "Clues";
  useEffect(() => { if (cluesOn && seated && encryptor) pWarmVote(encryptor).catch(() => {}); }, [cluesOn, seated, encryptor]);
  const raw = useProfiles(room ? room.players.filter((p) => p !== ZERO) : []);
  if (loadErr) return <div className="wrap" style={{ padding: 32 }}><ErrorBox error={loadErr} onRetry={reload} /></div>;
  if (!room) return <div className="wrap" style={{ padding: 32 }}><span className="spin" style={{ display: "inline-block", borderColor: "var(--lilac)", borderTopColor: "var(--ink)" }} /> Loading room…</div>;
  if (room.phase === "None") return <div className="wrap stack" style={{ padding: 32 }}><h1>ROOM #{idStr} DOESN'T EXIST</h1><Link to="/play">Back to Play</Link></div>;

  const n = room.phase === "Lobby" ? room.maxPlayers : room.joined;
  const profiles: Profile[] = distinctCharacters(room.players.slice(0, Math.max(n, room.joined)).map((a) => raw[a.toLowerCase()] ?? fallbackProfile(a)), w.address);
  const me = w.address ? room.players.findIndex((p) => p.toLowerCase() === w.address!.toLowerCase()) : -1;
  const sign = async () => w.getSigner();
  const secret = myCard !== undefined && myCard !== IMPOSTER_CARD ? wordAt(myCard) : undefined;
  const isHost = !!w.address && room.host.toLowerCase() === w.address.toLowerCase();
  const out = (i: number) => room.eliminated[i];
  const roleOf = (i: number) => (roles[i] === undefined ? "" : roles[i] ? " · IMPOSTER" : " · crew");
  const isImp = (i: number) => i === room.revealedImp1 || i === room.revealedImp2;
  const iAmOut = me >= 0 && out(me);
  const isBot = (i: number) => bots.seats.includes(room.players[i]?.toLowerCase());
  const live = !["Settled", "Cancelled"].includes(room.phase);
  const deadline = room.phaseDeadline;

  const seat = (i: number, note?: string) => {
    if (i >= room.joined) return <div key={i} className="seat empty" style={{ minHeight: 150, justifyContent: "center" }}><b className="display" style={{ fontSize: 18 }}>SEAT {i + 1}</b><span className="small">Waiting…</span></div>;
    const p = profiles[i];
    return (
      <div key={i} className={"seat" + (room.phase === "Clues" && room.clueTurn === i ? " turn" : "")} style={out(i) ? { opacity: 0.55, filter: "grayscale(0.8)" } : undefined}>
        <span className="avatar" style={{ width: "100%", aspectRatio: "1" }}><Avatar kind={p.kind} size="100%" /></span>
        <b className="display" style={{ fontSize: 17 }}>{p.name}{i === me ? " (you)" : ""}</b>
        {isBot(i) && <span className="chip small">BOT</span>}
        {out(i) && <b className="small" style={{ color: "#C4262C" }}>VOTED OUT{roleOf(i)}</b>}
        {note && <span className="small" style={{ fontWeight: 700 }}>{note}</span>}
      </div>
    );
  };
  const seats = (note?: (i: number) => string | undefined) => (
    <div className="grid" style={{ "--min": "120px" } as React.CSSProperties}>{Array.from({ length: n }, (_, i) => seat(i, note?.(i)))}</div>
  );
  const lastVote = room.voteRound > 0 && (
    <div className="panel flat" style={{ padding: 12 }}>
      <b>Last vote (round {room.voteRound}):</b> {room.lastEliminated === NONE ? "a tie or no votes, so nobody was voted out." : <>{profiles[room.lastEliminated]?.name} was voted out and was <b>{room.lastWasImposter ? "an IMPOSTER" : "crew"}</b>.</>}{" "}
      Verified totals: {Array.from({ length: room.joined }, (_, i) => `${profiles[i]?.name} ${room.lastTally[i]}`).join(" · ")}
    </div>
  );
  const totalClueRounds = room.phase === "Lobby" ? 0 : room.clueRound + (room.phase === "Clues" ? 1 : 0);

  return (
    <div className="wrap stack" style={{ padding: "28px 24px", gap: 22 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1 className="tag">PARTY ROOM #{idStr}</h1>
        <span className="row">
          <span className="chip">Stake {fmt(room.stake)} {CUSDT}</span>
          <span className="chip">{room.phase === "Lobby" ? `${room.joined}/${room.maxPlayers} seated` : `${room.aliveCount}/${room.joined} still in`}</span>
          {room.phase !== "Lobby" && room.phase !== "Cancelled" && <span className="chip">Vote {Math.min(room.voteRound + (["Clues", "Voting", "Tallying"].includes(room.phase) ? 1 : 0), room.maxVoteRounds)} of {room.maxVoteRounds}</span>}
          <span className="chip" style={{ background: "var(--butter)" }}>{PHASE_LABEL[room.phase] ?? room.phase}</span>
        </span>
      </div>

      {bots.active && live && (
        <div className="txs" role="status" aria-live="polite" style={{ background: "var(--lilac)" }}>
          <b className="display" style={{ minWidth: 90 }}>BOTS</b>
          <span>{bots.status || "The bots are getting ready…"} <span className="small">Keep this tab open: it plays the bots' moves and checks each result for you.</span></span>
        </div>
      )}

      {room.phase === "Lobby" && (
        <section className="panel stack" style={{ background: "var(--sky)" }}>
          <h2 style={{ fontSize: 28 }}>{room.joined}/{room.maxPlayers} PLAYERS SEATED</h2>
          <PartyRules n={Math.max(room.joined, 4) <= room.maxPlayers ? room.maxPlayers : room.joined} />
          {seats((i) => (i < room.joined ? "✓ STAKED" : undefined))}
          {now < room.lobbyDeadline && !bots.active && <ShareLink id={idStr!} />}
          <span>
            {now < room.lobbyDeadline
              ? <>The game starts when all {room.maxPlayers} seats fill{room.joined >= 4 ? <>, or when the host starts it now with {room.joined} players</> : null}. Room closes in <b>{left(room.lobbyDeadline, now)}</b>. If fewer than 4 players join by then, anyone can cancel the room and every stake is refunded in full.</>
              : room.joined >= 4 ? <>The lobby time is over. Anyone can start the game with the {room.joined} players seated.</> : <>The room didn't get 4 players in time. Anyone can cancel it and everyone gets their stake back.</>}
          </span>
          <div className="row">
            {me < 0 && now < room.lobbyDeadline && <button className="btn" disabled={act.busy} onClick={() => act.run("Take a seat", async (st) => { const s = await sign(); await prepareStake(s, room.stake, act.step); await pJoin(s, id, st); })}>Join for {fmt(room.stake)} <span className="sym">{CUSDT}</span></button>}
            {room.joined >= 4 && room.joined < room.maxPlayers && (isHost || now >= room.lobbyDeadline) && (
              <button className="btn" disabled={act.busy} onClick={() => act.run("Start the game", async (st) => pStart(await sign(), id, st))}>Start now with {room.joined} players</button>
            )}
            {room.joined < 4 && now >= room.lobbyDeadline && <button className="btn warn" disabled={act.busy} onClick={() => act.run("Cancel room", async (st) => pCancel(await sign(), id, st))}>Cancel room & refund</button>}
          </div>
        </section>
      )}

      {["Clues", "Voting", "Tallying", "RoleReveal"].includes(room.phase) && (
        <div className="grid" style={{ "--min": "320px", alignItems: "start" } as React.CSSProperties}>
          <div className="stack" style={{ gridColumn: "span 2", minWidth: 0 }}>
            {room.phase === "Clues" && (
              <section className="panel stack" style={{ background: "var(--butter)" }}>
                <h2 style={{ fontSize: 26 }}>CLUE ROUND {room.clueRound + 1} · {profiles[room.clueTurn]?.name.toUpperCase()}'S TURN</h2>
                <span className="small">{room.cluesBeforeVote > 1 ? "One more clue round after this one, then the vote." : "The vote comes right after this clue round."}</span>
                {seats((i) => (out(i) ? undefined : room.clues[room.clueRound][i] ? `“${room.clues[room.clueRound][i]}”` : i === room.clueTurn ? "thinking…" : i < room.clueTurn ? "(skipped)" : ""))}
                <span>Time left in this round: <b>{left(deadline, now)}</b></span>
                {me === room.clueTurn && !iAmOut && sentClue !== room.clueRound && (
                  myCard === undefined ? (
                  <b>Reveal your card first (it's on the right). Then the clue box checks you never say your own word.</b>
                ) : (
                <form className="row" onSubmit={(e) => {
                  e.preventDefault();
                  const c = clue.trim(); // send exactly what passed the check
                  if (act.busy || clueBlock(c, secret)) return;
                  act.run("Submit clue", async (st) => pClue(await sign(), id, c, st)).then((ok) => { if (ok) { setClue(""); setSentClue(room.clueRound); } });
                }}>
                  <label htmlFor="pclue">Your clue</label><input id="pclue" value={clue} maxLength={MAX_CLUE_BYTES} onChange={(e) => setClue(e.target.value)} placeholder="One word" />
                  <button className="btn" disabled={act.busy || !!clueBlock(clue, secret)}>Submit clue</button>
                  {clueBlock(clue, secret) && (clue.trim() ? <b role="alert" style={{ color: "#C4262C", flexBasis: "100%" }}>{clueBlock(clue, secret)}</b> : <span className="small" style={{ flexBasis: "100%" }}>{clueBlock(clue, secret)}</span>)}
                </form>
                )
                )}
                {!bots.active && now >= deadline && <button className="btn ghost" disabled={act.busy} onClick={() => act.run("Skip missing clues", async (st) => pSkip(await sign(), id, st))}>Time's up: skip missing clues</button>}
              </section>
            )}

            {room.phase === "Voting" && (
              <section className="panel stack" style={{ background: "var(--pink)" }}>
                <h2 style={{ fontSize: 26 }}>VOTE {room.voteRound + 1} · {room.votes}/{room.aliveCount} SEALED</h2>
                {seats((i) => (out(i) ? undefined : room.hasVoted[i] ? "✓ voted" : "…"))}
                <span>Time left: <b>{left(deadline, now)}</b></span>
                {me >= 0 && !iAmOut && !room.hasVoted[me] && sentVote !== room.voteRound && now < deadline && (
                  <div className="stack" style={{ gap: 10 }}>
                    <b>{myCard === IMPOSTER_CARD ? "Who do you want voted out? Blame a crew member." : `Who is ${room.numImposters - room.impostersCaught > 1 ? "an" : "the"} imposter?`} The most-voted player is out.</b>
                    <div className="row">{profiles.map((p, i) => i !== me && !out(i) && <button key={i} className={"btn " + (pick === i ? "" : "ghost")} onClick={() => setPick(i)}>{p.name}</button>)}</div>
                    {pick !== undefined && (
                      <div className="panel flat row" style={{ padding: 12 }}>
                        <span style={{ flex: "1 1 200px" }}>Seal your vote for <b>{profiles[pick].name}</b>? It's encrypted in your browser: nobody will ever see who you chose, only the totals.</span>
                        <button className="btn" disabled={act.busy} onClick={() => act.run("Seal vote", async (st) => pVote(await sign(), id, pick, st, encryptor)).then((ok) => { if (ok) { setPick(undefined); setSentVote(room.voteRound); } })}>{act.busy ? "Sealing…" : "Seal your vote"}</button>
                      </div>
                    )}
                  </div>
                )}
                {me >= 0 && room.hasVoted[me] && <b className="display" style={{ fontSize: 22, color: "#C4262C" }}>YOUR VOTE IS SEALED.</b>}
                {iAmOut && <span>You're out of this game, so you can't vote. You still win if your side wins.</span>}
                {!bots.active && (room.votes === room.aliveCount || now >= deadline) && <div><button className="btn" disabled={act.busy} onClick={() => act.run("Open the vote totals", async (st) => pRequestTally(await sign(), id, st))}>Count the votes</button></div>}
              </section>
            )}

            {room.phase === "Tallying" && (
              <section className="panel stack" style={{ background: "var(--butter)", alignItems: "center", textAlign: "center" }}>
                <h2 style={{ fontSize: 30 }}>COUNTING THE VOTES</h2>
                <span>The totals are ready to open. This step fetches them with a decryption proof, and the contract checks it before anyone is voted out. Individual votes stay secret forever.</span>
                {bots.active ? <b><span className="spin" style={{ display: "inline-block", verticalAlign: "middle" }} /> The bots are doing this step for you…</b> : <button className="btn" disabled={act.busy} onClick={() => act.run("Verify the vote totals", async (st) => pFinalizeTally(await sign(), id, st))}>Verify the vote totals</button>}
              </section>
            )}

            {room.phase === "RoleReveal" && room.lastEliminated !== NONE && (
              <section className="panel stack" style={{ background: "var(--peach)", alignItems: "center", textAlign: "center" }}>
                <h2 style={{ fontSize: 30 }}>{profiles[room.lastEliminated]?.name.toUpperCase()} IS VOTED OUT</h2>
                <span>With {room.lastTally[room.lastEliminated]} vote{room.lastTally[room.lastEliminated] === 1 ? "" : "s"}. Were they an imposter? Only their card is opened, with a decryption proof.</span>
                {bots.active ? <b><span className="spin" style={{ display: "inline-block", verticalAlign: "middle" }} /> The bots are doing this step for you…</b> : <button className="btn" disabled={act.busy} onClick={() => act.run("Reveal their role", async (st) => pFinalizeRole(await sign(), id, st))}>Reveal their role</button>}
              </section>
            )}

            {room.voteRound > 0 && room.phase !== "RoleReveal" && room.phase !== "Tallying" && lastVote}

            {totalClueRounds > 0 && (
              <section className="panel stack" style={{ gap: 6 }}>
                <b>ALL CLUES</b>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ borderCollapse: "collapse", width: "100%" }}>
                    <thead><tr><th style={{ textAlign: "left" }}>Player</th>{Array.from({ length: totalClueRounds }, (_, r) => <th key={r} style={{ textAlign: "left" }}>Round {r + 1}</th>)}</tr></thead>
                    <tbody>{Array.from({ length: room.joined }, (_, i) => (
                      <tr key={i} style={{ borderTop: "2px dashed var(--ink)" }}><td><b>{profiles[i]?.name}</b>{out(i) ? " (out)" : ""}</td>
                        {Array.from({ length: totalClueRounds }, (_, r) => <td key={r}>{room.clues[r][i] || "—"}</td>)}</tr>
                    ))}</tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
          {me >= 0 ? <SecretCard roomId={id} decrypt={pDecryptMyCard} onOpen={setMyCard} /> : <div className="panel">You're watching this room. Only seated players have cards.</div>}
        </div>
      )}

      {room.phase === "FinalReveal" && (
        <section className="panel stack" style={{ background: room.crewWon ? "var(--mint)" : "var(--pink)", alignItems: "center", textAlign: "center" }}>
          <h2 style={{ fontSize: 36 }}>{room.crewWon ? "THE CREW CAUGHT EVERY IMPOSTER!" : "THE IMPOSTERS SURVIVED!"}</h2>
          <span>{room.crewWon ? room.numImposters > 1 ? `All ${room.numImposters} imposters were voted out.` : "The imposter was voted out." : `After ${room.voteRound} vote round${room.voteRound > 1 ? "s" : ""}, ${room.numImposters - room.impostersCaught} imposter${room.numImposters - room.impostersCaught > 1 ? "s are" : " is"} still in.`} One last step opens who the imposters were and the word, checks the proof, and pays everyone.</span>
          {bots.active ? <b><span className="spin" style={{ display: "inline-block", verticalAlign: "middle" }} /> The bots are doing this step for you…</b> : <button className="btn" disabled={act.busy} onClick={() => act.run("Reveal & pay out", async (st) => pFinalizeGame(await sign(), id, st))}>Reveal everything & pay out</button>}
        </section>
      )}

      {room.phase === "Settled" && (
        <section className="panel stack" style={{ background: "var(--paper)" }}>
          <h2 style={{ fontSize: 34 }}>{room.crewWon ? "CREW WINS" : room.numImposters > 1 ? "IMPOSTERS WIN" : "IMPOSTER WINS"}</h2>
          <span>The secret word was <b className="display" style={{ fontSize: 26 }}>{wordAt(room.revealedWord)}</b>. {room.numImposters > 1 ? "The imposters were" : "The imposter was"} <b>{[room.revealedImp1, room.revealedImp2].filter((x) => x !== NONE).map((i) => profiles[i]?.name).join(" and ")}</b>.</span>
          {!room.crewWon && room.voteRound >= room.maxVoteRounds && <span>The crew used all {room.maxVoteRounds} vote{room.maxVoteRounds > 1 ? "s" : ""} for {room.joined} players without catching every imposter.</span>}
          {lastVote}
          <div className="stack" style={{ gap: 4 }}>
            {profiles.map((p, i) => {
              const won = isImp(i) !== room.crewWon;
              return <div key={i} className="row" style={{ justifyContent: "space-between", borderBottom: "2px dashed var(--ink)", padding: "4px 0" }}>
                <span><span className="avatar" style={{ width: 30, height: 30, display: "inline-block", verticalAlign: "middle" }}><Avatar kind={p.kind} size="100%" /></span> {p.name}{i === me ? " (you)" : ""}{isImp(i) ? " · imposter" : ""}{out(i) ? " · voted out" : ""}</span>
                <b>{fmt(room.stake)}{won && settled?.perWinner ? ` + ${fmt(settled.perWinner, 6)}` : won && !settled ? " + …" : ""} {CUSDT}</b>
              </div>;
            })}
          </div>
          <span className="small">Everyone gets their stake back; the winners split the yield, paid as private {CUSDT} (Zama's official confidential USDT). Each step was checked on-chain with a decryption proof.
            {settled && <> <a href={`${ETHERSCAN}/tx/${settled.tx}`} target="_blank" rel="noreferrer">Settlement transaction ({short(settled.tx)})</a>. Any player can send this last step, so it may come from another player’s address.</>}</span>
          <Link className="btn" to="/play" style={{ alignSelf: "flex-start" }}>Play again</Link>
        </section>
      )}

      {room.phase === "Cancelled" && <section className="panel stack"><h2>ROOM CANCELLED</h2><span>It didn't get 4 players in time. Everyone who joined got their stake back.</span><Link className="btn" to="/play" style={{ alignSelf: "flex-start" }}>Back to Play</Link></section>}

      <TxStatus tx={act.tx} />
      <ErrorBox error={act.err} />
    </div>
  );
}

export const PartyRoomPage = () => <NeedWallet><PartyRoom /></NeedWallet>;
