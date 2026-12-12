import { useProfiles } from "../lib/hooks";
import { useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useWallet } from "../lib/wallet";
import { ADDR, CSYM, DISCLAIMER, ETHERSCAN, GITHUB_URL, MODE, SYM, isDeployed } from "../lib/config";
import { short } from "../lib/format";
import { Avatar } from "./Avatar";

const NAV = [["/", "Home"], ["/play", "Play"], ["/demo", "Try the demo"], ["/how-to-play", "How to play"], ["/leaderboard", "Leaderboard"], ["/faq", "FAQ"], ["/privacy", "Privacy"]] as const;

function WalletButton() {
  const w = useWallet();
  const [open, setOpen] = useState(false);
  const prof = useProfiles(w.address ? [w.address] : [])[w.address?.toLowerCase() ?? ""];
  if (!w.address) {
    if (!w.hasWallet) return <a className="btn" href="https://metamask.io/download/" target="_blank" rel="noreferrer">Get a wallet</a>;
    return <button className="btn" onClick={() => w.connect().catch(() => {})} disabled={w.connecting}>{w.connecting ? "Connecting…" : "Connect"}</button>;
  }
  return (
    <div style={{ position: "relative" }} className="row">
      {w.onSepolia ? <span className="chip netchip" style={{ background: "var(--mint)" }}>● SEPOLIA TESTNET</span>
        : <button className="btn warn" onClick={() => w.switchToSepolia()}>Switch to Sepolia</button>}
      <button className="chip" style={{ cursor: "pointer", font: "inherit", fontWeight: 700, padding: "3px 14px 3px 4px" }} aria-expanded={open} onClick={() => setOpen(!open)}>
        {prof && <span style={{ width: 32, height: 32, display: "block" }}><Avatar kind={prof.kind} size="100%" /></span>}
        {prof?.name ?? ""} · {short(w.address)} ▾
      </button>
      {open && (
        <div className="menu" onClick={() => setOpen(false)}>
          <Link to="/profile">Player profile</Link>
          <Link to="/play">My games</Link>
          <Link to="/wallet">My wallet</Link>
          <span style={{ padding: "9px 12px", fontWeight: 600 }}>Network <b style={{ color: w.onSepolia ? "#16A34A" : "#C4262C" }}>{w.onSepolia ? "Sepolia ✓" : "Wrong network"}</b></span>
          <button onClick={w.disconnect} style={{ color: "#C4262C", borderTop: "2px dashed var(--ink)", borderRadius: 0 }}>Disconnect</button>
        </div>
      )}
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const demo = useLocation().pathname.startsWith("/demo");
  const [menu, setMenu] = useState(false);
  return (
    <>
      <a href="#main" className="sr-only" style={{ position: "absolute", left: -9999 }}>Skip to content</a>
      {demo && <div className="banner"><span>SIMULATED DEMO — NO BLOCKCHAIN TRANSACTIONS</span></div>}
      <div className="small" role="note" style={{ textAlign: "center", padding: "4px 12px", background: "var(--ink)", color: "var(--paper)" }}>{DISCLAIMER}</div>
      <header className="top">
        <div className="wrap">
          <Link to="/" className="logo"><img src="/favicon.svg" alt="" width="44" height="44" />IMPOSTR YIELD!</Link>
          <button className="btn ghost menu-btn" aria-expanded={menu} aria-controls="main-nav" onClick={() => setMenu(!menu)}>{menu ? "Close ✕" : "Menu ☰"}</button>
          <nav id="main-nav" className={"main" + (menu ? " open" : "")} aria-label="Main" onClick={() => setMenu(false)}>
            {NAV.map(([to, label]) => <NavLink key={to} to={to} end={to === "/"}>{label}</NavLink>)}
          </nav>
          <WalletButton />
        </div>
      </header>
      <main id="main">{children}</main>
      <footer>
        <div className="wrap stack" style={{ padding: "28px 24px", gap: 8 }}>
          <img src="/logo.svg" alt="" width="58" height="80" />
          <span className="display" style={{ fontSize: 26 }}>IMPOSTR YIELD!</span>
          <span><b>{DISCLAIMER}</b></span>
          <span className="small">Runs on the Sepolia testnet with test tokens only. Built with Fully Homomorphic Encryption on the Zama Protocol. <a href={GITHUB_URL} target="_blank" rel="noreferrer">Source on GitHub</a></span>
          {isDeployed() && <span className="small">Contracts on Sepolia: <a href={`${ETHERSCAN}/address/${ADDR.game}`} target="_blank" rel="noreferrer">Game</a> · <a href={`${ETHERSCAN}/address/${ADDR.token}`} target="_blank" rel="noreferrer">{SYM}</a> · <a href={`${ETHERSCAN}/address/${ADDR.cToken}`} target="_blank" rel="noreferrer">{CSYM} (ERC-7984)</a> · <a href={`${ETHERSCAN}/address/${ADDR.vault}`} target="_blank" rel="noreferrer">{MODE === "aave" ? "Aave yield vault" : "Yield vault"}</a></span>}
        </div>
      </footer>
    </>
  );
}
