// Player name + character (cosmetic only). Stored in Supabase as an append-only log of
// wallet-signed entries; every entry is signature-checked on read, so nobody can set
// another wallet's profile. If Supabase is unreachable, a character is derived from the address.
import { createClient } from "@supabase/supabase-js";
import { verifyMessage, type JsonRpcSigner } from "ethers";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";
import { CHARACTER_NAMES, KINDS, type Kind } from "./characters";

export type Profile = { address: string; name: string; kind: Kind; verified: boolean };

const db = SUPABASE_URL && SUPABASE_ANON_KEY ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } }) : null;
export const profilesOnline = () => !!db;

export const NAME_RE = /^[A-Za-z0-9 _.-]{2,16}$/;

// A short address tag tells two players with the same character apart.
const fallbackName = (address: string, kind: Kind) => `${CHARACTER_NAMES[kind]} ${address.slice(2, 5).toUpperCase()}`;

export function fallbackProfile(address: string): Profile {
  const kind = KINDS[parseInt(address.slice(-2), 16) % KINDS.length];
  return { address, name: fallbackName(address, kind), kind, verified: false };
}

/**
 * Gives everyone at a table a different character where possible, so "Sleuth E45" and "Sleuth 3BE" don't sit together.
 * Saved profiles and the viewer keep theirs; only characters picked from an address move to one nobody has.
 */
export function distinctCharacters(table: Profile[], me?: string): Profile[] {
  const fixed = (p: Profile) => p.verified || p.address.toLowerCase() === me?.toLowerCase();
  const used = new Set(table.filter(fixed).map((p) => p.kind));
  return table.map((p) => {
    if (fixed(p)) return p;
    const kind = used.has(p.kind) ? KINDS.find((k) => !used.has(k)) ?? p.kind : p.kind;
    used.add(kind);
    return kind === p.kind ? p : { ...p, kind, name: fallbackName(p.address, kind) };
  });
}

const message = (address: string, name: string, kind: string, ts: number) =>
  `Imposter Yield profile\naddress: ${address.toLowerCase()}\nname: ${name}\ncharacter: ${kind}\ntime: ${ts}`;

type Row = { address: string; name: string; kind: string; ts: number; sig: string };

function valid(r: Row): boolean {
  if (!NAME_RE.test(r.name) || !KINDS.includes(r.kind as Kind)) return false;
  try { return verifyMessage(message(r.address, r.name, r.kind, r.ts), r.sig).toLowerCase() === r.address.toLowerCase(); }
  catch { return false; }
}

const cache = new Map<string, Profile>();

export async function getProfiles(addresses: string[]): Promise<Record<string, Profile>> {
  const want = [...new Set(addresses.map((a) => a.toLowerCase()))].filter((a) => !/^0x0+$/.test(a));
  const out: Record<string, Profile> = {};
  const missing = want.filter((a) => { const c = cache.get(a); if (c) out[a] = c; return !c; });
  if (missing.length && db) {
    const { data } = await db.from("profiles").select("address,name,kind,ts,sig").in("address", missing).order("ts", { ascending: false }).limit(200);
    for (const r of (data ?? []) as Row[]) {
      const a = r.address.toLowerCase();
      if (!out[a] && valid(r)) out[a] = { address: a, name: r.name, kind: r.kind as Kind, verified: true };
    }
  }
  for (const a of want) { out[a] ??= fallbackProfile(a); cache.set(a, out[a]); }
  return out;
}

export async function saveProfile(signer: JsonRpcSigner, name: string, kind: Kind): Promise<Profile> {
  if (!NAME_RE.test(name)) throw new Error("Use 2–16 letters, numbers, spaces, dots, dashes or underscores.");
  if (!db) throw new Error("Profile storage is offline, so your character is picked from your address for now.");
  const address = (await signer.getAddress()).toLowerCase();
  const ts = Date.now();
  const sig = await signer.signMessage(message(address, name, kind, ts));
  const { error } = await db.from("profiles").insert({ address, name, kind, ts, sig });
  if (error) throw new Error("Could not save your profile: " + error.message);
  const p = { address, name, kind, verified: true };
  cache.set(address, p);
  window.dispatchEvent(new Event("profile-updated"));
  return p;
}
