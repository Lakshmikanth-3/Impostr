import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getRoom, openRoomIds, type Room } from "../lib/game";
import { CSYM, PARTY_AVAILABLE, SYM, isDeployed } from "../lib/config";
import { PARTY_SYM, openParties, type PRoom } from "../lib/party";
import { fmt } from "../lib/format";

/** Real open rooms on Sepolia (party and quick games), read from the contracts. Shown only when there is at least one. */
function LiveRooms() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [parties, setParties] = useState<PRoom[]>([]);
  useEffect(() => {
    if (!isDeployed()) return;
    const load = () => {
      openRoomIds(6).then((ids) => Promise.all(ids.map(getRoom))).then(setRooms).catch(() => {});
      if (PARTY_AVAILABLE) openParties(6).then(setParties).catch(() => {});
    };
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);
  if (!rooms.length && !parties.length) return null;
  return (
    <section style={{ borderTop: "3px solid var(--ink)", background: "var(--butter)" }}>
      <div className="wrap stack" style={{ padding: "32px 24px" }}>
        <h2 className="tag">TABLES OPEN RIGHT NOW</h2>
        <span>Real rooms on Sepolia waiting for players. Jump in.</span>
        <div className="grid" style={{ "--min": "220px" } as React.CSSProperties}>
          {parties.map((r) => (
            <Link key={`party-${r.id}`} to={`/party/${r.id}`} className="panel stack" style={{ padding: 16, gap: 4, textDecoration: "none", boxShadow: "4px 4px 0 var(--ink)" }}>
              <b className="display" style={{ fontSize: 22 }}>PARTY ROOM #{r.id.toString()}</b>
              <span>{r.joined}/{r.maxPlayers} seated · {fmt(r.stake)} {PARTY_SYM} stake</span>
              <span className="small">{r.maxPlayers - r.joined} seat{r.maxPlayers - r.joined === 1 ? "" : "s"} left · join →</span>
            </Link>
          ))}
          {rooms.map((r) => (
            <Link key={r.id.toString()} to={`/room/${r.id}`} className="panel stack" style={{ padding: 16, gap: 4, textDecoration: "none", boxShadow: "4px 4px 0 var(--ink)" }}>
              <b className="display" style={{ fontSize: 22 }}>ROOM #{r.id.toString()}</b>
              <span>{r.joined}/4 seated · {fmt(r.stake)} {SYM} stake</span>
              <span className="small">{4 - r.joined} seat{4 - r.joined === 1 ? "" : "s"} left · join →</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
import { Avatar } from "../components/Avatar";
import { CHARACTER_NAMES, KINDS } from "../lib/characters";
import { FAQ, HOW_TO } from "./content";

const BG = ["var(--butter)", "var(--mint)", "var(--sky)", "var(--pink)", "var(--lilac)", "var(--peach)", "var(--butter)", "var(--mint)"];

export function Home() {
  return (
    <>
      <section className="wrap" style={{ padding: "48px 24px 56px", display: "flex", flexWrap: "wrap", gap: 40, alignItems: "center" }}>
        <div className="stack" style={{ flex: "1 1 440px", minWidth: 0, gap: 20 }}>
          <h1 className="tag" style={{ fontSize: "clamp(48px,7vw,84px)", padding: "12px 24px 16px", transform: "rotate(-1.5deg)" }}>IMPOSTR YIELD!</h1>
          <p className="display" style={{ margin: 0, fontSize: 34 }}>Find the imposter. Keep your secrets. Win the yield.</p>
          <p style={{ margin: 0, fontSize: 22, maxWidth: 560 }}>A multiplayer social deduction game powered by confidential blockchain technology. Nobody knows your secret identity until the final reveal.</p>
          <div className="row">
            <Link className="btn" to="/play">Play now</Link>
            <Link className="btn ghost" to="/how-to-play">How to play</Link>
            <Link className="btn ghost" style={{ background: "var(--butter)" }} to="/demo">Try demo · no wallet</Link>
          </div>
        </div>
        <div className="panel flat" style={{ flex: "1 1 520px", minWidth: 0, padding: 0, overflow: "hidden", background: "var(--sky)" }}>
          <img src="table.jpg" alt="Four players around a game table, each holding a secret card" style={{ width: "100%", display: "block" }} />
        </div>
      </section>

      <LiveRooms />

      <section style={{ borderTop: "3px solid var(--ink)", background: "var(--sky)" }}>
        <div className="wrap stack" style={{ padding: "40px 24px" }}>
          <span className="tag">HOW THE GAME WORKS</span>
          <ol className="grid" style={{ "--min": "200px", listStyle: "none", margin: 0, padding: 0 } as React.CSSProperties}>
            {HOW_TO.map((h, i) => (
              <li key={i} className="panel stack" style={{ padding: 14, gap: 8, boxShadow: "4px 4px 0 var(--ink)" }}>
                <div className="row" style={{ gap: 10, flexWrap: "nowrap" }}><span className="avatar" style={{ width: 52, height: 52 }}><Avatar kind={h.kind} size="100%" /></span><span className="display" style={{ fontSize: 22 }}>{i + 1}. {h.t}</span></div>
                <span style={{ fontSize: 17 }}>{h.d}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section style={{ borderTop: "3px solid var(--ink)", background: "var(--mint)" }}>
        <div className="wrap stack" style={{ padding: "40px 24px" }}>
          <span className="tag">MEET THE CHARACTERS</span>
          <p style={{ margin: 0 }}>Pick one when you set up your player. Just for looks: they never change your chances.</p>
          <div className="grid" style={{ "--min": "130px" } as React.CSSProperties}>
            {KINDS.map((k, i) => (
              <div key={k} className="seat" style={{ background: BG[i] }}>
                <span className="avatar" style={{ width: "100%", aspectRatio: "1" }}><Avatar kind={k} size="100%" /></span>
                <span className="display" style={{ fontSize: 18 }}>{CHARACTER_NAMES[k].toUpperCase()}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section style={{ borderTop: "3px solid var(--ink)" }}>
        <div className="wrap grid" style={{ padding: "40px 24px", "--min": "300px" } as React.CSSProperties}>
          <div className="panel stack" style={{ background: "var(--lilac)" }}>
            <h2 style={{ fontSize: 30 }}>WHAT STAYS SECRET</h2>
            <span>Who the imposter is, until the reveal.</span><span>The secret word, until the reveal.</span><span>Every individual vote, forever.</span><span>Your {CSYM} payout balance, forever.</span>
          </div>
          <div className="panel stack" style={{ background: "var(--butter)" }}>
            <h2 style={{ fontSize: 30 }}>HOW CONFIDENTIAL GAMING WORKS</h2>
            <span>The game uses Fully Homomorphic Encryption (FHE): the contract can shuffle, compare and count encrypted values without ever seeing them.</span>
            <Link to="/privacy">Read the Privacy Center →</Link>
          </div>
          <div className="panel stack" style={{ background: "var(--peach)" }}>
            <h2 style={{ fontSize: 30 }}>HOW THE YIELD WORKS</h2>
            <span>Every stake sits in a yield vault while you play. Afterwards everyone gets their stake back, and the winners split what it earned.</span>
          </div>
          <div className="panel stack" style={{ background: "var(--pink)" }}>
            <h2 style={{ fontSize: 30 }}>PROVABLY VERIFIED RESULTS</h2>
            <span>The result is opened with a decryption proof, and the contract checks the proof before paying out. No proof, no result.</span>
          </div>
        </div>
      </section>

      <section style={{ borderTop: "3px solid var(--ink)", background: "var(--muted)" }}>
        <div className="wrap stack" style={{ padding: "40px 24px" }}>
          <span className="tag">FAQ</span>
          {FAQ.slice(0, 4).map((f) => <details key={f.q} className="faq"><summary>{f.q}</summary><div>{f.a}</div></details>)}
          <Link to="/faq">All questions →</Link>
        </div>
      </section>

      <section style={{ borderTop: "3px solid var(--ink)", background: "var(--butter)" }}>
        <div className="wrap stack" style={{ padding: "48px 24px", alignItems: "center", textAlign: "center" }}>
          <h2 style={{ fontSize: 48 }}>READY TO FIND THE IMPOSTER?</h2>
          <div className="row" style={{ justifyContent: "center" }}><Link className="btn" to="/play">Play now</Link><Link className="btn ghost" to="/demo">Try the demo</Link></div>
        </div>
      </section>
    </>
  );
}
