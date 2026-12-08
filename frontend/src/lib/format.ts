import { formatUnits, parseUnits } from "ethers";

export const DECIMALS = 6;
export const fmt = (v: bigint, dp = 2) => Number(formatUnits(v, DECIMALS)).toFixed(dp);
export const toUnits = (s: string) => parseUnits(s || "0", DECIMALS);
export const short = (a?: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
export const ZERO = "0x0000000000000000000000000000000000000000";
