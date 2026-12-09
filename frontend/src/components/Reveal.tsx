import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Avatar } from "./Avatar";
import type { Profile } from "../lib/profiles";
import { wordAt } from "../lib/words";
import { CSYM, ETHERSCAN } from "../lib/config";
import { fmt } from "../lib/format";

export type RevealData = {
  players: Profile[]; imposter: number; word: number; votes: number[]; crewWon: boolean;
  stake: bigint; yieldPerWinner: bigint; tx?: string; me?: number; simulated?: boolean;
};

const DEMO_BEATS = ["The votes are in", "Result (simulated)", "Vote totals", "The imposter is…", "The secret word", "Winner", "Rewards", "Done"];

const BEATS = ["The votes are in", "Result verified", "Vote totals", "The imposter is…", "The secret word", "Winner", "Rewards", "Settlement"];
const COLORS = ["#F5B8CB", "#9FD3F2", "#FCE9A6", "#CDB0E0", "#F8C6A5", "#FFFDF7", "#6D4AE0"];

/** Plays only on data the contract has already verified (phase Settled), or on clearly labelled demo data. */
export function Reveal({ d, onPlayAgain }: { d: RevealData; onPlayAgain?: () => void }) {
  const beats = d.simulated ? DEMO_BEATS : BEATS;
  const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [beat, setBeat] = useState(reduced ? BEATS.length : 0);
  useEffect(() => {
    if (beat >= BEATS.length) return;
    const t = setTimeout(() => setBeat((b) => b + 1), beat === 3 ? 1800 : 1100);
    return () => clearTimeout(t);
  }, [beat]);
  const imp = d.players[d.imposter];
  const winners = d.crewWon ? 3 : 1;
  const top = Math.max(...d.votes);
  const tie = top > 0 && d.votes.filter((v) => v === top).length > 1;
  const mood = d.crewWon ? { bg: "var(--mint)", fg: "var(--ink)", stamp: "CREW WINS!", stampBg: "var(--ink)" } : { bg: "var(--ink)", fg: "var(--paper)", stamp: "THE IMPOSTER GOT AWAY!", stampBg: "var(--red)" };

  return (
    <div className="stack" style={{ gap: 20 }}>
      <ol className="row" style={{ listStyle: "none", margin: 0, padding: 0, gap: 6 }} aria-label="Reveal progress">
        {beats.map((b, i) => <li key={b} className="chip" style={{ background: i < beat ? "var(--mint)" : "var(--paper)", opacity: i <= beat ? 1 : 0.45, fontSize: 14 }}>{i + 1}. {b}</li>)}
      </ol>
      {beat >= 1 && <div className="chip pop" style={{ background: "var(--mint)", alignSelf: "flex-start" }}>{d.simulated ? "✓ Demo result (simulated, no proof)" : "✓ Decryption proof checked on-chain by the contract"}</div>}
      {beat >= 2 && (
        <div className="grid pop" style={{ "--min": "150px" } as React.CSSProperties}>
          {d.players.map((p, i) => {
            const isImp = beat >= 3 && i === d.imposter;
            return (
              <div key={i} className="seat" style={{ background: isImp ? "var(--pink)" : "var(--paper)", transform: isImp ? "rotate(-3deg) scale(1.04)" : undefined, transition: "all .5s" }}>
                <span className="avatar" style={{ width: "100%", aspectRatio: "1" }}><Avatar kind={p.kind} size="100%" /></span>
                <b className="display">{p.name}{d.me === i && p.name !== "You" ? " (you)" : ""}</b>
                <span>{d.votes[i]} vote{d.votes[i] === 1 ? "" : "s"}</span>
                {isImp && <b style={{ color: "#C4262C" }}>IMPOSTER</b>}
              </div>
            );
          })}
        </div>
      )}
      {beat >= 4 && <div className="pop" style={{ textAlign: "center" }}><span className="small">The secret word was</span><div className="display" style={{ fontSize: 64 }}>{wordAt(d.word)}</div></div>}
      {beat >= 5 && (
        <div className="panel pop stack" style={{ background: mood.bg, color: mood.fg, position: "relative", overflow: "hidden", boxShadow: d.crewWon ? undefined : "6px 6px 0 var(--red)" }}>
          {d.crewWon && !reduced && COLORS.concat(COLORS).map((c, i) => <span key={i} aria-hidden style={{ position: "absolute", left: `${4 + i * 7}%`, top: 0, width: 10, height: 16, background: c, border: "2px solid var(--ink)", animation: `fall 3s linear ${i * 0.21}s infinite` }} />)}
          <span className="tag" style={{ background: mood.stampBg, fontSize: 40 }}>{mood.stamp}</span>
          <span>{d.crewWon ? <>The crew caught <b>{d.me === d.imposter ? "you" : imp?.name}</b>!</> : <><b>{d.me === d.imposter ? "You" : imp?.name}</b> survived the vote{tie ? " thanks to a tie" : top === 0 ? " because nobody voted" : ""}.</>}</span>
          {beat >= 6 && (
            <div className="stack" style={{ gap: 4 }}>
              {d.players.map((p, i) => {
                const won = d.crewWon ? i !== d.imposter : i === d.imposter;
                return <div key={i} className="row" style={{ justifyContent: "space-between", borderBottom: "2px dashed currentColor", padding: "4px 0" }}><span>{p.name}{i === d.imposter ? " (imposter)" : ""}</span><b>{fmt(d.stake)} {won && d.yieldPerWinner > 0n ? `+ ${fmt(d.yieldPerWinner, 4)}` : ""} {CSYM}</b></div>;
              })}
              <span className="small">Every stake goes back. {winners > 1 ? "The 3 crew members split the yield." : "The imposter takes all the yield."} Paid as private {CSYM}: your balance stays encrypted.</span>
            </div>
          )}
          {beat >= 7 && (
            <div className="row">
              {onPlayAgain ? <button className="btn" onClick={onPlayAgain}>Play again</button> : <Link className="btn" to="/play">Play again</Link>}
              {d.tx && <a className="btn ghost" href={`${ETHERSCAN}/tx/${d.tx}`} target="_blank" rel="noreferrer">Settlement tx on Etherscan</a>}
            </div>
          )}
        </div>
      )}
      {beat < BEATS.length && <button className="btn ghost" style={{ alignSelf: "flex-start" }} onClick={() => setBeat(BEATS.length)}>Skip animation</button>}
    </div>
  );
}
