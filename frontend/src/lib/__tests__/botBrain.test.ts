import { describe, expect, it } from "vitest";
import { BOT_CLUES, VAGUE_CLUES, botClue, botTurns, botVote, guessWord, suspicion } from "../botBrain";
import { clueBlock } from "../clues";
import { IMPOSTER_CARD, WORDS } from "../words";

const VOLCANO = WORDS.indexOf("VOLCANO");

describe("bot clue lists", () => {
  it("cover every word with clues that pass the same check players do", () => {
    for (const w of WORDS) {
      expect(new Set(BOT_CLUES[w]).size).toBe(BOT_CLUES[w].length);
      for (const c of BOT_CLUES[w]) expect(clueBlock(c, w), `${w}: ${c}`).toBe("");
    }
    for (const c of VAGUE_CLUES) expect(clueBlock(c)).toBe("");
  });
});

describe("botClue", () => {
  it("hints at the bot's own word and never repeats a clue", () => {
    const heard: string[] = [];
    for (let i = 0; i < BOT_CLUES.VOLCANO.length; i++) {
      const c = botClue(VOLCANO, heard);
      expect(BOT_CLUES.VOLCANO).toContain(c);
      expect(heard).not.toContain(c);
      heard.push(c);
    }
    expect(VAGUE_CLUES).toContain(botClue(VOLCANO, heard)); // list used up
  });
  it("makes an imposter bluff from public clues, or stay vague", () => {
    expect(BOT_CLUES.VOLCANO).toContain(botClue(IMPOSTER_CARD, ["lava", "crater"], () => 0));
    expect(VAGUE_CLUES).toContain(botClue(IMPOSTER_CARD, ["lava", "crater"], () => 0.9));
    expect(VAGUE_CLUES).toContain(botClue(IMPOSTER_CARD, [], () => 0)); // speaks first: nothing to copy
  });
  it("treats an unopened card like an imposter's, so it can't leak a word", () =>
    expect(VAGUE_CLUES).toContain(botClue(undefined, [], () => 0)));
});

describe("botVote", () => {
  const clues = [["lava", "ash"], ["magma", "crater"], ["big", "fun"], ["smoke", "danger"]];
  it("crew vote for vague clues over unusual but real ones", () => {
    expect(suspicion(clues[2], "VOLCANO")).toBeGreaterThan(suspicion(clues[3], "VOLCANO") + 1.5);
    for (const r of [0, 0.5, 0.99]) expect(botVote(0, VOLCANO, clues, [true, true, true, true], () => r)).toBe(2);
  });
  it("never picks itself or a player who is out", () => {
    for (const card of [VOLCANO, IMPOSTER_CARD, undefined])
      for (let k = 0; k < 50; k++) expect([0, 3]).toContain(botVote(1, card, clues, [true, true, false, true]));
  });
});

describe("guessWord", () => {
  it("finds the word the clues point to", () => {
    expect(guessWord(["Lava", "magma"])).toBe("VOLCANO");
    expect(guessWord(["xyz"])).toBeUndefined();
  });
});

describe("botTurns", () => {
  const room = { clueTurn: 2, clueRound: 0, cluesBeforeVote: 2, joined: 4, eliminated: [false, false, false, false] };
  const isBot = (s: number) => s !== 1; // the human sits in seat 1
  it("runs to the human's turn, across the end of a round", () =>
    expect(botTurns(room, isBot)).toEqual([{ seat: 2, round: 0 }, { seat: 3, round: 0 }, { seat: 0, round: 1 }]));
  it("stops where the vote starts", () =>
    expect(botTurns({ ...room, clueRound: 1, cluesBeforeVote: 1 }, isBot)).toEqual([{ seat: 2, round: 1 }, { seat: 3, round: 1 }]));
  it("waits on the human's turn and skips players who are out", () => {
    expect(botTurns({ ...room, clueTurn: 1 }, isBot)).toEqual([]);
    expect(botTurns({ ...room, cluesBeforeVote: 1, eliminated: [false, false, false, true] }, isBot)).toEqual([{ seat: 2, round: 0 }]);
  });
  it("lists each bot once even when everyone else is out", () =>
    expect(botTurns({ ...room, eliminated: [true, true, false, false] }, () => true).map((t) => t.seat)).toEqual([2, 3]));
});
