import { Avatar } from "./Avatar";
import type { Profile } from "../lib/profiles";
import { ETHERSCAN } from "../lib/config";
import { short } from "../lib/format";

export type TxState = { s: "prep" | "wallet" | "pending" | "done"; hash?: string; label: string } | null;

export function TxStatus({ tx }: { tx: TxState }) {
  if (!tx) return null;
  const look = { prep: ["WORKING", "var(--lilac)", "Preparing (encrypting or fetching a proof). This can take up to 30 s…"], wallet: ["WAITING", "var(--butter)", "Confirm in your wallet…"], pending: ["PENDING", "var(--sky)", "Sent. Waiting for Sepolia (about 12 s)"], done: ["DONE", "var(--mint)", "Confirmed"] }[tx.s];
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
      <b>{error.startsWith("You rejected") ? "Cancelled." : "Something went wrong."}</b>
      <span>{error}</span>
      {onRetry && <div><button className="btn" onClick={onRetry}>Try again</button></div>}
    </div>
  );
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
