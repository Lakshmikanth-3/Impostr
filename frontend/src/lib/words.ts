// Public word list. The contract draws an encrypted index (0-31) into this list.
// Keep in the same order forever: indexes from past rounds point into it.
export const WORDS = [
  "PIZZA", "VOLCANO", "GUITAR", "PENGUIN", "ROCKET", "CASTLE", "PIRATE", "RAINBOW",
  "DRAGON", "COFFEE", "TORNADO", "SUBMARINE", "CACTUS", "LIBRARY", "BANANA", "TELESCOPE",
  "IGLOO", "DINOSAUR", "CIRCUS", "ROBOT", "WATERFALL", "MUMMY", "SNOWMAN", "JUNGLE",
  "MAGNET", "LIGHTHOUSE", "SUSHI", "VAMPIRE", "SKATEBOARD", "OCTOPUS", "COMPASS", "FIREWORKS",
] as const;

export const IMPOSTER_CARD = 255;
export const wordAt = (i: number) => WORDS[i] ?? `WORD #${i}`;
