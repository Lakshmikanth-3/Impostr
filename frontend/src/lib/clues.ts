/** One word, letters only, and never the secret word itself. Returns an error message or "". */
export function clueError(clue: string, secret?: string) {
  const c = clue.trim();
  if (!c) return "";
  if (/\s/.test(c)) return "One word only, no spaces.";
  if (!/^[A-Za-z][A-Za-z'-]*$/.test(c)) return "Letters only.";
  if (secret && givesAwayWord(c, secret)) return "You can't say the secret word (or a word built from it)!";
  return "";
}

/** Max clue size the contracts accept, in UTF-8 bytes. */
export const MAX_CLUE_BYTES = 24;

/**
 * Why a clue can't be sent yet, or "" when it can. Unlike clueError, an empty clue
 * is blocked too, so every way of submitting (button or Enter) runs the same check.
 */
export function clueBlock(clue: string, secret?: string) {
  const c = clue.trim();
  if (!c) return "Type a one-word clue.";
  if (new TextEncoder().encode(c).length > MAX_CLUE_BYTES) return "That clue is too long.";
  return clueError(c, secret);
}

/**
 * True when a clue is the secret word or a close form of it: it contains the word, the word contains it
 * (4+ letters), or both share the word's first 5 letters (VOLCANO / VOLCANIC, DRAGON / DRAGONS).
 */
export function givesAwayWord(clue: string, secret: string) {
  const c = clue.toUpperCase().replace(/[^A-Z]/g, ""), w = secret.toUpperCase();
  if (!c) return false;
  if (c.includes(w) || (c.length >= 4 && w.includes(c))) return true;
  const stem = w.slice(0, Math.min(5, w.length - 1));
  return stem.length >= 4 && c.startsWith(stem);
}
