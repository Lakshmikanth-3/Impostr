import { useEffect, useState } from "react";
import { Avatar } from "./Avatar";
import { getProfiles, type Profile } from "../lib/profiles";
import { AAVE_AVAILABLE, ETHERSCAN, MODE, OFFICIAL_CUSDT, SYM, setMode } from "../lib/config";
import { short } from "../lib/format";

export type TxState = { s: "wallet" | "pending" | "done"; hash?: string; label: string } | null;

export function TxStatus({ tx }: { tx: TxState }) {
  if (!tx) return null;
  const look = { wallet: ["WAITING", "var(--butter)", "Confirm in your wallet…"], pending: ["PENDING", "var(--sky)", "Sent. Waiting for Sepolia (about 12 s)"], done: ["DONE", "var(--mint)", "Confirmed"] }[tx.s];
  return (
    <div className="txs" style={{ background: look[1] }} role="status" aria-live="polite">
      <b className="display" style={{ minWidth: 90 }}>{look[0]}</b>
      <span>{tx.label}: {look[2]}{tx.hash && <> · <a href={`${ETHERSCAN}/tx/${tx.hash}`} target="_blank" rel="noreferrer">view on Etherscan</a></>}</span>
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <div className="err stack" role="alert" style={{ gap: 8 }}>
      <b>Something went wrong.</b>
      <span>{error}</span>
      {onRetry && <div><button className="btn" onClick={onRetry}>Try again</button></div>}
    </div>
  );
}

export function useProfiles(addresses: string[]) {
  const key = addresses.map((a) => a.toLowerCase()).join(",");
  const [map, setMap] = useState<Record<string, Profile>>({});
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const f = () => setTick((t) => t + 1);
    window.addEventListener("profile-updated", f);
    return () => window.removeEventListener("profile-updated", f);
  }, []);
  useEffect(() => {
    let live = true;
    if (key) getProfiles(key.split(",")).then((m) => live && setMap(m)).catch(() => {});
    return () => { live = false; };
  }, [key, tick]);
  return map;
}

export function PlayerTag({ p, size = 40 }: { p?: Profile; size?: number }) {
  if (!p) return null;
  return (
    <span className="row" style={{ gap: 8 }}>
      <span className="avatar" style={{ width: size, height: size, borderRadius: 8 }}><Avatar kind={p.kind} size="100%" /></span>
      <span><b>{p.name}</b> <span className="small muted">{short(p.address)}</span></span>
    </span>
  );
}

/** Picks which of the two games you play: the fast tUSD game or the real Aave LINK game. */
export function ModeSwitch() {
  if (!AAVE_AVAILABLE) return null;
  const opt = (m: "demo" | "aave", label: string) => (
    <button className={"btn " + (MODE === m ? "" : "ghost")} aria-pressed={MODE === m} onClick={() => MODE !== m && setMode(m)}>{label}</button>
  );
  return (
    <div className="panel stack" style={{ gap: 8 }}>
      <b>YIELD SOURCE</b>
      <div className="row" role="group" aria-label="Yield source">{opt("demo", `Fast demo yield (${MODE === "aave" ? (OFFICIAL_CUSDT ? "USDT" : "tUSD") : SYM})`)}{opt("aave", "Real Aave yield (LINK)")}</div>
      <span className="small">{MODE === "aave"
        ? "Stakes are lent to Aave V3 on Sepolia and the winners share the real interest they earn. It is small over a short round, so payouts show 6 decimals. If Aave is short of cash at the reveal, the payout waits: nothing is lost and you can verify the result again later. The stake is Aave's test LINK, because Aave's Sepolia stablecoins are full (over their supply caps). The faucet mints it from Aave's public faucet."
        : "Stakes go into a test vault that pays a fixed simulated rate from its own reserve, so every round shows a visible yield. " + (OFFICIAL_CUSDT ? "Stakes are Zama's official test USDT and payouts are Zama's official confidential cUSDT (ERC-7984), from Zama's Sepolia token registry." : "Test tUSD comes from our faucet.")}
        {" "}Each mode is its own game contract with its own rooms.</span>
    </div>
  );
}
