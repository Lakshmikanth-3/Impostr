// How practice bots think. Pure functions: no chain, no wallet, no React.
// A bot only ever uses what its own seat could know: its card, the public clues, and who is still in.
import { givesAwayWord } from "./clues";
import { IMPOSTER_CARD, WORDS } from "./words";

export const BOT_CLUES: Record<(typeof WORDS)[number], string[]> = {
  PIZZA: ["cheese", "slice", "oven", "pepperoni", "italian", "dough", "crust", "delivery"],
  VOLCANO: ["lava", "eruption", "mountain", "ash", "magma", "crater", "hot", "hawaii"],
  GUITAR: ["strings", "music", "chords", "strum", "acoustic", "band", "solo", "rock"],
  PENGUIN: ["ice", "waddle", "tuxedo", "antarctic", "flightless", "bird", "colony", "cold"],
  ROCKET: ["launch", "space", "fuel", "countdown", "astronaut", "moon", "orbit", "fast"],
  CASTLE: ["king", "tower", "moat", "knight", "stone", "medieval", "drawbridge", "queen"],
  PIRATE: ["ship", "treasure", "parrot", "eyepatch", "sword", "sea", "hook", "captain"],
  RAINBOW: ["colors", "storm", "arc", "sky", "leprechaun", "sunshine", "spectrum", "gold"],
  DRAGON: ["fire", "wings", "scales", "legend", "myth", "knight", "flying", "hoard"],
  COFFEE: ["mug", "morning", "bean", "espresso", "caffeine", "latte", "barista", "awake"],
  TORNADO: ["twister", "wind", "funnel", "storm", "kansas", "spinning", "destruction", "siren"],
  SUBMARINE: ["underwater", "periscope", "torpedo", "navy", "deep", "yellow", "sonar", "hatch"],
  CACTUS: ["desert", "spikes", "prickly", "green", "dry", "needles", "sand", "succulent"],
  LIBRARY: ["books", "quiet", "shelves", "reading", "borrow", "study", "silence", "pages"],
  BANANA: ["yellow", "peel", "monkey", "fruit", "bunch", "tropical", "slippery", "split"],
  TELESCOPE: ["stars", "lens", "astronomy", "planets", "galileo", "observatory", "zoom", "night"],
  IGLOO: ["ice", "snow", "arctic", "dome", "cold", "shelter", "blocks", "frozen"],
  DINOSAUR: ["extinct", "fossil", "jurassic", "reptile", "ancient", "bones", "meteor", "huge"],
  CIRCUS: ["clown", "tent", "acrobat", "juggler", "trapeze", "ringmaster", "popcorn", "elephant"],
  ROBOT: ["metal", "machine", "circuits", "android", "beep", "future", "battery", "programmed"],
  WATERFALL: ["niagara", "river", "cliff", "splash", "mist", "cascade", "plunge", "nature"],
  MUMMY: ["egypt", "bandages", "pyramid", "tomb", "pharaoh", "curse", "wrapped", "ancient"],
  SNOWMAN: ["carrot", "winter", "scarf", "melting", "frosty", "cold", "buttons", "children"],
  JUNGLE: ["vines", "tarzan", "monkeys", "tropical", "wild", "trees", "tiger", "amazon"],
  MAGNET: ["attract", "metal", "poles", "fridge", "iron", "compass", "field", "repel"],
  LIGHTHOUSE: ["beacon", "coast", "ships", "lamp", "sea", "rocks", "tower", "keeper"],
  SUSHI: ["rice", "fish", "japan", "wasabi", "chopsticks", "seaweed", "raw", "rolls"],
  VAMPIRE: ["blood", "fangs", "dracula", "garlic", "coffin", "night", "bat", "immortal"],
  SKATEBOARD: ["wheels", "tricks", "ramp", "ollie", "park", "helmet", "street", "grind"],
  OCTOPUS: ["tentacles", "ink", "ocean", "eight", "suckers", "sea", "squishy", "arms"],
  COMPASS: ["north", "needle", "direction", "navigate", "hiking", "explorer", "map", "magnetic"],
  FIREWORKS: ["explosion", "celebration", "night", "colorful", "loud", "sparkle", "july", "boom"],
};

/** Safe words an imposter falls back on. Giving one of these looks suspicious to the crew. */
export const VAGUE_CLUES = ["classic", "popular", "big", "fun", "famous", "interesting", "old", "special", "nice", "common", "strange", "cool"];

type Rand = () => number;
const pickOne = <T,>(a: readonly T[], rand: Rand) => a[Math.min(a.length - 1, Math.floor(rand() * a.length))];
const norm = (s: string) => s.trim().toLowerCase();

/** The word the public clues point to most, or undefined when nothing matches. */
export function guessWord(heard: string[]): (typeof WORDS)[number] | undefined {
  const said = new Set(heard.map(norm).filter(Boolean));
  let best: (typeof WORDS)[number] | undefined, top = 0;
  for (const w of WORDS) {
    const score = BOT_CLUES[w].filter((c) => said.has(c)).length;
    if (score > top) { top = score; best = w; }
  }
  return best;
}

/**
 * One clue for a bot. Crew hint at their word. An imposter (or a bot whose card is not open yet) does not
 * know it: it either bluffs from what it heard or says something vague. Never repeats a clue.
 */
export function botClue(card: number | undefined, heard: string[], rand: Rand = Math.random): string {
  const used = new Set(heard.map(norm));
  const fresh = (list: readonly string[]) => list.filter((c) => !used.has(c));
  const word = card !== undefined && card !== IMPOSTER_CARD ? WORDS[card] : undefined;
  if (word) {
    const own = fresh(BOT_CLUES[word]).filter((c) => !givesAwayWord(c, word));
    if (own.length) return pickOne(own, rand);
  } else if (rand() < 0.5) {
    const guess = guessWord(heard);
    const bluff = guess ? fresh(BOT_CLUES[guess]) : [];
    if (bluff.length) return pickOne(bluff, rand);
  }
  const vague = fresh(VAGUE_CLUES);
  return pickOne(vague.length ? vague : VAGUE_CLUES, rand);
}

/** How odd a player's clues look to someone who knows the word. Higher is more suspicious. */
export function suspicion(clues: string[], word: (typeof WORDS)[number]): number {
  return clues.reduce((sum, raw) => {
    const c = norm(raw);
    if (!c) return sum + 1.5; // stayed silent
    if (BOT_CLUES[word].includes(c)) return sum;
    return sum + (VAGUE_CLUES.includes(c) ? 2 : 0.75); // an unknown clue may just be a clever one
  }, 0);
}

/** Which seat a bot votes for. Crew follow the clues, with some doubt; an imposter blames anyone else still in. */
export function botVote(seat: number, card: number | undefined, cluesBySeat: string[][], alive: boolean[], rand: Rand = Math.random): number {
  const others = alive.map((a, i) => (a && i !== seat ? i : -1)).filter((i) => i >= 0);
  if (card === undefined || card === IMPOSTER_CARD) return pickOne(others, rand);
  return others
    .map((i) => ({ i, s: suspicion(cluesBySeat[i], WORDS[card]) + rand() * 1.5 }))
    .sort((a, b) => b.s - a.s)[0].i;
}

/**
 * Seats that will speak next, in order, up to (not including) the first one that isn't a bot's.
 * Lets consecutive bots send their clues into the same block instead of one block each.
 * A seat appears once at most, so each bot has a single transaction in flight.
 */
export function botTurns(r: { clueTurn: number; clueRound: number; cluesBeforeVote: number; joined: number; eliminated: boolean[] }, isBot: (seat: number) => boolean) {
  const alive = Array.from({ length: r.joined }, (_, i) => i).filter((i) => !r.eliminated[i]);
  const out: { seat: number; round: number }[] = [];
  let at = alive.indexOf(r.clueTurn), round = r.clueRound, left = r.cluesBeforeVote;
  while (at >= 0 && left > 0 && isBot(alive[at]) && !out.some((t) => t.seat === alive[at])) {
    out.push({ seat: alive[at], round });
    if (++at === alive.length) { at = 0; round++; left--; }
  }
  return out;
}
