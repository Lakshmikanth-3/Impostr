import { Link } from "react-router-dom";
import { Avatar } from "../components/Avatar";
import { FAQ, HOW_TO } from "./content";
import { CUSDT, DISCLAIMER } from "../lib/config";

const Page = ({ children }: { children: React.ReactNode }) => <div className="wrap stack" style={{ padding: "32px 24px", gap: 24 }}>{children}</div>;

export function HowToPlay() {
  return (
    <Page>
      <h1 className="tag">HOW TO PLAY</h1>
      <ol className="stack" style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {HOW_TO.map((h, i) => (
          <li key={i} className="panel row" style={{ flexWrap: "nowrap", gap: 16, boxShadow: "4px 4px 0 var(--ink)" }}>
            <span className="avatar" style={{ width: 72, height: 72 }}><Avatar kind={h.kind} size="100%" /></span>
            <span><b className="display" style={{ fontSize: 26 }}>{i + 1}. {h.t}</b><br />{h.d}</span>
          </li>
        ))}
      </ol>
      <div className="grid" style={{ "--min": "300px" } as React.CSSProperties}>
        <div className="panel stack" style={{ background: "var(--mint)" }}><h2 style={{ fontSize: 28 }}>THE CREW</h2><span>You know the secret word. Give clues that show you know it, without making it easy for the imposter to guess. Then vote out the player whose clues didn't fit.</span></div>
        <div className="panel stack" style={{ background: "var(--pink)" }}><h2 style={{ fontSize: 28 }}>THE IMPOSTER (1, OR 2 AT 8-10 PLAYERS)</h2><span>You don't know the word. Listen to the others, then give clues vague enough to blend in. Survive every vote and the imposters take all the yield.</span></div>
        <div className="panel stack" style={{ background: "var(--butter)" }}><h2 style={{ fontSize: 28 }}>HOW THE WINNER IS DECIDED</h2><span>After each vote the most-voted player is out (a tie removes nobody). The crew wins once every imposter is out. If an imposter is still in when the vote rounds run out, the imposters win.</span></div>
      </div>
      <div className="panel stack" style={{ overflowX: "auto" }}>
        <h2 style={{ fontSize: 28 }}>ROUNDS BY TABLE SIZE (PARTY GAME)</h2>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead><tr><th style={{ textAlign: "left" }}>Players</th><th style={{ textAlign: "left" }}>Imposters</th><th style={{ textAlign: "left" }}>Clue rounds before 1st vote</th><th style={{ textAlign: "left" }}>Most vote rounds</th></tr></thead>
          <tbody>{[4, 5, 6, 7, 8, 9, 10].map((n) => <tr key={n} style={{ borderTop: "2px dashed var(--ink)" }}><td>{n}</td><td>{n >= 8 ? 2 : 1}</td><td>2</td><td>{Math.floor((n - 1) / 2)}</td></tr>)}</tbody>
        </table>
        <span className="small">Before each vote after the first there is 1 more clue round. The quick 4-player game has 1 clue round and 1 vote.</span>
      </div>
      <div className="panel stack" style={{ background: "var(--sky)" }}>
        <h2 style={{ fontSize: 28 }}>PRACTICE ROUND</h2>
        <span>The secret word is <b>PIZZA</b>. Clues go around the table:</span>
        <span>Sleuth: <b>"cheese"</b> · Glitch: <b>"slice"</b> · Captain Rook: <b>"round"</b> · Zorp: <b>"oven"</b></span>
        <span>"Round" fits a pizza, but it also fits a lot of things. Captain Rook might be bluffing. Who would you vote for?</span>
        <div className="row"><Link className="btn" to="/demo">Play a practice round</Link></div>
      </div>
    </Page>
  );
}

export function Faq() {
  return (
    <Page>
      <h1 className="tag">FAQ</h1>
      <div className="stack" style={{ gap: 10 }}>{FAQ.map((f) => <details key={f.q} className="faq"><summary>{f.q}</summary><div>{f.a}</div></details>)}</div>
    </Page>
  );
}

export function Privacy() {
  return (
    <Page>
      <h1 className="tag">PRIVACY CENTER</h1>
      <p style={{ margin: 0, fontSize: 22 }}>Fully Homomorphic Encryption (FHE) lets the game work on encrypted information without first exposing the secret. Here is exactly what is private and what is public.</p>
      <div className="grid" style={{ "--min": "300px" } as React.CSSProperties}>
        <div className="panel stack" style={{ background: "var(--lilac)", gap: 8 }}><h2 style={{ fontSize: 28 }}>PRIVATE</h2>
          <span>Who the imposter is, until the reveal</span><span>The secret word, until the reveal</span><span>Your card: only your wallet can decrypt it</span><span>Every individual vote, forever</span><span>Your {CUSDT} balance, forever</span><span>Whether a stake transfer moved any money, forever</span></div>
        <div className="panel stack" style={{ gap: 8 }}><h2 style={{ fontSize: 28 }}>PUBLIC</h2>
          <span>Player addresses and seats</span><span>The stake amount</span><span>Clues you submit (they're meant to be heard)</span><span>Whether a player has voted (not who for)</span><span>Final imposter, word and vote totals after the reveal</span><span>Transaction data on Sepolia</span></div>
        <div className="panel stack" style={{ background: "var(--butter)", gap: 8 }}><h2 style={{ fontSize: 28 }}>HOW THE REVEAL IS VERIFIED</h2>
          <span>1. After voting, the contract marks the imposter, word and vote totals as ready to open.</span><span>2. Zama's relayer returns the values plus a signed decryption proof.</span><span>3. The contract checks the proof on-chain.</span><span>4. Only then does it decide the winner and pay out.</span></div>
      </div>
      <div className="panel stack" style={{ background: "var(--muted)", gap: 8 }}>
        <h2 style={{ fontSize: 28 }}>HONEST LIMITS</h2>
        <span>• Stakes and payouts are encrypted {CUSDT} transfers, but because the result and stake are public, anyone can work out how one round's yield was split.</span>
        <span>• A confidential transfer can't fail in public. If a player's {CUSDT} balance is too low, the game takes 0 and pays that seat 0, and nobody else can tell. The app checks your own balance first, so this doesn't happen to you by accident.</span>
        <span>• Votes stay encrypted, but totals are public. If only one person votes in a round, or everyone picks the same player, the totals show how they voted.</span>
        <span>• Clues are public on purpose. What you say can give you away.</span>
        <span>• This app keeps your decrypted card only in memory while the tab is open. It never saves it to storage, logs or URLs.</span>
        <span>• In "Play now with bots", this browser holds the bots' test wallets, so it could open their cards. Those rooms are for practice. Your own card and vote are protected as usual.</span>
        <span>• Player names and characters are stored off-chain in a small database, signed by your wallet. They are public.</span>
        <span><b>{DISCLAIMER}</b></span>
      </div>
    </Page>
  );
}
