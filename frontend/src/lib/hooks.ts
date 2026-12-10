import { useEffect, useState } from "react";
import type { TxState } from "../components/ui";
import { friendlyError, type TxStep } from "./game";
import { getProfiles, type Profile } from "./profiles";

/** Seconds since epoch, ticking once a second. */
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
    setTx({ s: "prep", label }); // busy at once, so a slow step (encryption, proofs) can't be clicked twice
    try { await fn((s, h) => setTx({ s, hash: h, label })); reload(); return true; }
    catch (e) { setErr(friendlyError(e)); setTx(null); return false; }
  };
  return { tx, err, run, clearErr: () => setErr(undefined), busy: !!tx && tx.s !== "done" };
}

/** Profiles for a list of addresses; refetches when the local player saves a new one. */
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
