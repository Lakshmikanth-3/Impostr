// SIMULATED DEMO: everything here runs in the browser with made-up bots.
// No wallet, no transactions, no encryption, and nothing here is presented as a real result.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Avatar } from "../components/Avatar";
import { CHARACTER_NAMES, type Kind } from "../lib/characters";
import { Reveal } from "../components/Reveal";
import type { Profile } from "../lib/profiles";
import { WORDS } from "../lib/words";
import { CSYM, SYM } from "../lib/config";
import { clueError } from "../lib/clues";

const DEMO_CLUES: Record<string, string[]> = {
  PIZZA: ["cheese", "slice", "oven", "pepperoni"], VOLCANO: ["lava", "eruption", "mountain", "ash"], PENGUIN: ["ice", "waddle", "tuxedo", "antarctic"],
  ROCKET: ["launch", "space", "fuel", "countdown"], CASTLE: ["king", "tower", "moat", "knight"], COFFEE: ["mug", "morning", "bean", "espresso"],
  DRAGON: ["fire", "wings", "scales", "legend"], OCTOPUS: ["tentacles", "ink", "ocean", "eight"],
};
const VAGUE = ["round", "big", "warm", "classic", "popular", "fun"];
const BOTS: Kind[] = ["hacker", "pirate", "alien"];
const rnd = (n: number) => Math.floor(Math.random() * n);

const shuffle = <T,>(a: T[]) => a.map((v) => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map(([, v]) => v);

export function Demo() {
  const [round, setRound] = useState(0);
  return <DemoRound key={round} onPlayAgain={() => { setRound((r) => r + 1); window.scrollTo(0, 0); }} />;
}

function DemoRound({ onPlayAgain }: { onPlayAgain: () => void }) {
  const setup = useMemo(() => {
    const keys = Object.keys(DEMO_CLUES);
    const word = keys[rnd(keys.length)];
    return { word, wordIndex: WORDS.indexOf(word as (typeof WORDS)[number]), imposter: rnd(4), vague: VAGUE[rnd(VAGUE.length)], pool: shuffle(DEMO_CLUES[word]) };
  }, []);
  const players: Profile[] = [{ address: "you", name: "You", kind: "detective", verified: false }, ...BOTS.map((k, i) => ({ address: `bot${i}`, name: CHARACTER_NAMES[k], kind: k, verified: false }))];
  const [stage, setStage] = useState<"lobby" | "card" | "clues" | "vote" | "reveal">("lobby");
  const [seated, setSeated] = useState(1);
  const [cardOpen, setCardOpen] = useState(false);
  const [clues, setClues] = useState<string[]>([]);
  const [myClue, setMyClue] = useState("");
  const clueErr = clueError(myClue, setup.imposter === 0 ? undefined : setup.word);
  const [pick, setPick] = useState<number>();
  const [votes, setVotes] = useState<number[]>();

  useEffect(() => {
    if (stage !== "lobby") return;
    if (seated === 4) { const t = setTimeout(() => setStage("card"), 1400); return () => clearTimeout(t); }
    const t = setTimeout(() => setSeated((s) => s + 1), 700);
    return () => clearTimeout(t);
  }, [stage, seated]);

  // Bots give clues in seat order; you are seat 0, so you go first.
  useEffect(() => {
    if (stage !== "clues" || clues.length === 0 || clues.length >= 4) return;
    const seat = clues.length;
    const t = setTimeout(() => {
      // Bots never repeat a clue that was already given: they fall back to the spare clue in slot 0.
      setClues((c) => {
        const own = seat === setup.imposter ? setup.vague : setup.pool[seat];
        const used = c.map((x) => x.toLowerCase());
        const pick = [own, setup.pool[0], ...VAGUE].find((x) => !used.includes(x.toLowerCase())) ?? own;
        return [...c, pick];
      });
    }, 1200);
    return () => clearTimeout(t);
  }, [stage, clues, setup]);
  useEffect(() => { if (stage === "clues" && clues.length === 4) { const t = setTimeout(() => setStage("vote"), 900); return () => clearTimeout(t); } }, [stage, clues]);

  const seal = () => {
    if (pick === undefined) return;
    const v = [0, 0, 0, 0];
    v[pick]++;
    for (let s = 1; s < 4; s++) {
      // Crew bots usually spot the vague clue; the imposter bot votes for someone else.
      const target = s === setup.imposter ? [0, 1, 2, 3].filter((x) => x !== s)[rnd(3)] : Math.random() < (setup.imposter === 0 ? 0.4 : 0.7) && setup.imposter !== s ? setup.imposter : [0, 1, 2, 3].filter((x) => x !== s)[rnd(3)];
      v[target]++;
    }
    setVotes(v); setStage("reveal");
  };

  const top = votes ? Math.max(...votes) : 0;
  const crewWon = !!votes && votes.filter((x) => x === top).length === 1 && votes[setup.imposter] === top;
  const imMe = setup.imposter === 0;

  return (
    <div className="wrap stack" style={{ padding: "28px 24px", gap: 24 }}>
      <div className="row" style={{ justifyContent: "space-between" }}><h1 className="tag">PRACTICE ROUND</h1><span className="chip" style={{ background: "var(--butter)" }}>Bots · no wallet · nothing is real</span></div>
      <div className="grid" style={{ "--min": "150px" } as React.CSSProperties}>
        {players.map((p, i) => i < seated ? (
          <div key={i} className={"seat pop" + (stage === "clues" && clues.length === i ? " turn" : "")}>
            <span className="avatar" style={{ width: "100%", aspectRatio: "1" }}><Avatar kind={p.kind} size="100%" /></span>
            <b className="display">{p.name}</b>
            {clues[i] !== undefined && <span style={{ fontWeight: 700 }}>“{clues[i]}”</span>}
          </div>
        ) : <div key={i} className="seat empty" style={{ justifyContent: "center", minHeight: 200 }}><b className="display">SEAT {i + 1}</b><span className="small">Joining…</span></div>)}
      </div>

      {stage === "lobby" && seated === 4 && <div className="tag pop" style={{ alignSelf: "center", fontSize: 48, animation: "pop .45s ease-out both" }}>ALL PLAYERS READY</div>}

      {(stage === "card" || stage === "clues" || stage === "vote") && (
        <div className="panel row" style={{ background: cardOpen ? (imMe ? "var(--pink)" : "var(--mint)") : "var(--lilac)", gap: 20 }}>
          <div className={"card " + (cardOpen ? "pop" : "sealed")} style={{ background: cardOpen ? "var(--paper)" : undefined }}>
            {cardOpen ? <span className="display" style={{ fontSize: imMe ? 28 : 38, color: imMe ? "#C4262C" : undefined }}>{imMe ? "IMPOSTER" : setup.word}</span> : <span className="lock">?</span>}
          </div>
          <div className="stack" style={{ flex: "1 1 260px" }}>
            <h2 style={{ fontSize: 28 }}>{!cardOpen ? "YOUR SECRET IS READY" : imMe ? "YOU ARE THE IMPOSTER!" : "YOUR SECRET WORD IS: " + setup.word}</h2>
            <span className="small">In the real game this card is encrypted on-chain and only your wallet can decrypt it.</span>
            {!cardOpen && <div><button className="btn" onClick={() => setCardOpen(true)}>Reveal my card</button></div>}
            {cardOpen && stage === "card" && <div><button className="btn" onClick={() => setStage("clues")}>Continue to clues</button></div>}
            {stage === "clues" && clues.length === 0 && (
              <form className="row" onSubmit={(e) => { e.preventDefault(); if (myClue.trim() && !clueErr) setClues([myClue.trim()]); }}>
                <label htmlFor="dc">Your clue</label><input id="dc" value={myClue} maxLength={24} onChange={(e) => setMyClue(e.target.value)} placeholder="One word" autoFocus />
                <button className="btn" disabled={!myClue.trim() || !!clueErr}>Submit clue</button>
                {!myClue.trim() && <span className="small" style={{ flexBasis: "100%" }}>Type one word that hints at your card.</span>}
                {clueErr && <b role="alert" style={{ color: "#C4262C", flexBasis: "100%" }}>{clueErr}</b>}
              </form>
            )}
            {stage === "vote" && (
              <div className="stack" style={{ gap: 10 }}>
                <b>{imMe ? "Who do you want voted out? Blame a crew member." : "Who is the imposter?"}</b>
                <div className="row">{players.map((p, i) => i > 0 && <button key={i} className={"btn " + (pick === i ? "" : "ghost")} onClick={() => setPick(i)}>{p.name}</button>)}</div>
                {pick !== undefined && <div className="row"><span>Seal your vote for <b>{players[pick].name}</b>? You can't change it after.</span><button className="btn" onClick={seal}>Seal your vote</button></div>}
              </div>
            )}
          </div>
        </div>
      )}

      {stage === "reveal" && votes && (
        <section className="panel">
          <Reveal d={{ players, imposter: setup.imposter, word: setup.wordIndex, votes, crewWon, stake: 10_000_000n, yieldPerWinner: crewWon ? 333_333n : 1_000_000n, me: 0, simulated: true }} onPlayAgain={onPlayAgain} />
          <p className="small">Demo numbers are made up: a 10 {SYM} stake and 1.00 {SYM} of yield, paid out as {CSYM}. <Link to="/play">Play a real round on Sepolia →</Link></p>
        </section>
      )}
    </div>
  );
}
