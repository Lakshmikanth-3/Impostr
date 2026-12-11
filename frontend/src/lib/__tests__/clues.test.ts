import { describe, expect, it } from "vitest";
import { MAX_CLUE_BYTES, clueBlock, clueError, givesAwayWord } from "../clues";

describe("clueError", () => {
  it("accepts one plain word", () => {
    expect(clueError("cheese", "PIZZA")).toBe("");
    expect(clueError("rock'n-roll")).toBe("");
  });
  it("treats an empty clue as not yet typed", () => expect(clueError("   ")).toBe(""));
  it("rejects spaces", () => expect(clueError("hot dog")).toMatch(/one word/i));
  it("rejects digits and symbols", () => {
    expect(clueError("abc1")).toMatch(/letters/i);
    expect(clueError("-dash")).toMatch(/letters/i);
  });
  it("rejects the secret word, in any case and inside a longer word", () => {
    expect(clueError("pizza", "PIZZA")).toMatch(/secret/i);
    expect(clueError("Pizzas", "PIZZA")).toMatch(/secret/i);
  });
  it("lets the imposter (no secret) say anything valid", () => expect(clueError("pizza")).toBe(""));
});

describe("clueBlock (the guard every submit path uses)", () => {
  it("blocks an empty clue with a message", () => expect(clueBlock("  ")).toMatch(/type/i));
  it("blocks the secret word, so pressing Enter can't send it", () => expect(clueBlock("Vampires", "VAMPIRE")).toMatch(/secret/i));
  it("blocks clues over the contract's byte limit", () => expect(clueBlock("a".repeat(MAX_CLUE_BYTES + 1))).toMatch(/too long/i));
  it("lets a valid clue through", () => expect(clueBlock("fangs", "VAMPIRE")).toBe(""));
});

describe("givesAwayWord", () => {
  it("catches words built from the secret word", () => {
    expect(givesAwayWord("VOLCANIC", "VOLCANO")).toBe(true);
    expect(givesAwayWord("dragons", "DRAGON")).toBe(true);
    expect(givesAwayWord("pizz", "PIZZA")).toBe(true);
  });
  it("allows unrelated clues", () => {
    expect(givesAwayWord("lava", "VOLCANO")).toBe(false);
    expect(givesAwayWord("vole", "VOLCANO")).toBe(false);
    expect(givesAwayWord("ice", "PENGUIN")).toBe(false);
  });
});
