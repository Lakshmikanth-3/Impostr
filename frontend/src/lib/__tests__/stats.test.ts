import { describe, expect, it } from "vitest";
import { tally } from "../stats";
import { distinctCharacters, fallbackProfile, type Profile } from "../profiles";

describe("tally", () => {
  it("credits the winning side, counting the same wallet across games", () => {
    const s = tally([
      { players: ["0xA", "0xB", "0xC", "0xD"], imposters: [1], crewWon: true },
      { players: ["0xa", "0xB", "0xC", "0xD"], imposters: [0, 1], crewWon: false },
    ]);
    const of = (a: string) => s.find((x) => x.address === a);
    expect(of("0xa")).toEqual({ address: "0xa", games: 2, crew: 1, imp: 1, wins: 2 });
    expect(of("0xb")).toEqual({ address: "0xb", games: 2, crew: 0, imp: 1, wins: 1 });
    expect(s[0].address).toBe("0xa");
  });
});

describe("distinctCharacters", () => {
  const addr = (n: number) => "0x" + n.toString(16).padStart(40, "0"); // the last byte picks the character

  it("gives 8 players 8 different characters, and the viewer keeps theirs", () => {
    const table = Array.from({ length: 8 }, (_, i) => fallbackProfile(addr(8 * i))); // all the same character
    const out = distinctCharacters(table, table[3].address);
    expect(new Set(out.map((p) => p.kind)).size).toBe(8);
    expect(out[3]).toEqual(table[3]);
    expect(out[0].name).not.toBe(table[0].name);
  });

  it("never changes a saved profile, and copes with more players than characters", () => {
    const saved: Profile = { ...fallbackProfile(addr(0)), name: "Maya", verified: true };
    const out = distinctCharacters([saved, ...Array.from({ length: 9 }, (_, i) => fallbackProfile(addr(i)))]);
    expect(out[0]).toEqual(saved);
    expect(out).toHaveLength(10);
  });
});
