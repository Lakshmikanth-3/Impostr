import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { impostersFor, voteRoundsFor } from "../party";

const sol = readFileSync(new URL("../../../../contracts/ImposterParty.sol", import.meta.url), "utf8");
const constant = (name: string) => Number(new RegExp(`${name} = (\\d+)`).exec(sol)?.[1]);

// The UI explains the rules from these helpers, so they must match the contract exactly.
describe("party rules", () => {
  const sizes = Array.from({ length: constant("MAX_PLAYERS") - constant("MIN_PLAYERS") + 1 }, (_, i) => i + constant("MIN_PLAYERS"));

  it("covers 4 to 10 players", () => expect(sizes).toEqual([4, 5, 6, 7, 8, 9, 10]));
  it("deals 1 imposter up to 7 players and 2 from 8", () =>
    expect(sizes.map(impostersFor)).toEqual([1, 1, 1, 1, 2, 2, 2]));
  it("allows (n-1)/2 vote rounds", () => expect(sizes.map(voteRoundsFor)).toEqual([1, 2, 2, 3, 3, 4, 4]));
  it("always leaves the crew outnumbering the imposters at the start", () =>
    sizes.forEach((n) => expect(n - impostersFor(n)).toBeGreaterThan(impostersFor(n))));
  it("fits every round's clues in the contract's clue table", () => {
    // 2 clue rounds before the first vote, then 1 before each later vote.
    sizes.forEach((n) => expect(voteRoundsFor(n) + 1).toBeLessThanOrEqual(constant("MAX_CLUE_ROUNDS")));
  });
});
