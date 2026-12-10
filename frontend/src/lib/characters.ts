// Eight original cartoon characters. Cosmetic only: they never affect gameplay.
export const KINDS = ["detective","hacker","scientist","doctor","ninja","robot","pirate","alien"] as const;
export type Kind = (typeof KINDS)[number];
export const CHARACTER_NAMES: Record<Kind, string> = {"detective":"Sleuth","hacker":"Glitch","scientist":"Dr. Fizz","doctor":"Doc Pulse","ninja":"Shade","robot":"Bolt-9","pirate":"Captain Rook","alien":"Zorp"};
