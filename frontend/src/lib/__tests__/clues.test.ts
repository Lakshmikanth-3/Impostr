import { describe, expect, it } from "vitest";
import { clueError } from "../clues";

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
