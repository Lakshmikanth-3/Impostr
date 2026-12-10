import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { IMPOSTER_CARD, WORDS, wordAt } from "../words";

const sol = readFileSync(new URL("../../../../contracts/ImposterParty.sol", import.meta.url), "utf8");
const constant = (name: string) => Number(new RegExp(`${name} = (\\d+)`).exec(sol)?.[1]);

describe("word list", () => {
  it("has exactly as many words as the contract draws from", () => expect(WORDS.length).toBe(constant("WORD_COUNT")));
  it("has no duplicates", () => expect(new Set(WORDS).size).toBe(WORDS.length));
  it("is all upper-case single words, so the clue check works", () => WORDS.forEach((w) => expect(w).toMatch(/^[A-Z]+$/)));
  it("keeps the imposter card outside the word range", () => expect(IMPOSTER_CARD).toBeGreaterThanOrEqual(WORDS.length));
  it("labels an unknown index instead of crashing", () => {
    expect(wordAt(0)).toBe("PIZZA");
    expect(wordAt(99)).toBe("WORD #99");
  });
});
