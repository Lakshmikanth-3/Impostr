import { useEffect, useRef, useState } from "react";
import { botAddresses, botsInRoom, runBots } from "./bots";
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
  /** For an action made of several transactions: shows its own label for each one. */
  const step = (label: string): TxStep => (s, hash) => setTx({ s, hash, label });
  return { tx, err, run, step, clearErr: () => { setErr(undefined); setTx((t) => (t?.s === "done" ? null : t)); }, busy: !!tx && tx.s !== "done" };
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

/**
 * Plays this browser's practice bots while the room page is open. `status` says what they are doing and
 * `seats` holds their addresses; both are empty in a normal room. Only one tab runs the bots at a time.
 */
export function usePracticeBots(id: bigint, reload: () => void) {
  const [status, setStatus] = useState("");
  const [seats, setSeats] = useState<string[]>([]);
  const latest = useRef(reload);
  useEffect(() => { latest.current = reload; }, [reload]);
  useEffect(() => {
    if (!botsInRoom(id)) return;
    const stop = new AbortController();
    const say = (s: string) => { if (!stop.signal.aborted) setStatus(s); };
    const play = () => runBots(id, stop.signal, say, () => latest.current());
    botAddresses(id).then((a) => { if (!stop.signal.aborted) setSeats(a); }).catch(() => {});
    const run = navigator.locks ? navigator.locks.request("impostr-practice-bots", { signal: stop.signal }, play) : play();
    run.catch((e) => { if (!stop.signal.aborted) say(friendlyError(e)); });
    return () => stop.abort();
  }, [id]);
  return { status, seats, active: botsInRoom(id) > 0 };
}
