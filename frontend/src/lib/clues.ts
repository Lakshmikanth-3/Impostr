/** One word, letters only, and never the secret word itself. Returns an error message or "". */
export function clueError(clue: string, secret?: string) {
  const c = clue.trim();
  if (!c) return "";
  if (/\s/.test(c)) return "One word only, no spaces.";
  if (!/^[A-Za-z][A-Za-z'-]*$/.test(c)) return "Letters only.";
  if (secret && c.toUpperCase().includes(secret.toUpperCase())) return "You can't say the secret word!";
  return "";
}
