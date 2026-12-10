// All deployment settings come from Vite env vars (see frontend/.env.example).
const env = import.meta.env;

export const SEPOLIA_ID = 11155111;
export const SEPOLIA_HEX = "0xaa36a7";

type Addr = `0x${string}`;
export const MAIN_ADDR = {
  game: (env.VITE_GAME_ADDRESS ?? "") as Addr,
  token: (env.VITE_TOKEN_ADDRESS ?? "") as Addr,
  vault: (env.VITE_VAULT_ADDRESS ?? "") as Addr,
  cToken: (env.VITE_CTOKEN_ADDRESS ?? "") as Addr,
};
const AAVE_ADDR = {
  game: (env.VITE_AAVE_GAME_ADDRESS ?? "") as Addr,
  token: (env.VITE_AAVE_TOKEN_ADDRESS ?? "") as Addr,
  vault: (env.VITE_AAVE_VAULT_ADDRESS ?? "") as Addr,
  cToken: (env.VITE_AAVE_CTOKEN_ADDRESS ?? "") as Addr,
};

// Two games run side by side: "demo" pays yield from a test vault's reserve (fast and predictable),
// "aave" lends the stakes to Aave V3 on Sepolia and pays the real interest it earns. Its stake token is
// LINK6: Aave's test LINK in 6-decimal units (Aave's Sepolia stablecoins are over their supply caps).
// The choice is a plain preference (no secrets), kept in localStorage; switching reloads the page.
export type YieldMode = "demo" | "aave";
// Off unless VITE_AAVE_ENABLED=1: the Aave game only shows when its deposits are known to work.
export const AAVE_AVAILABLE = env.VITE_AAVE_ENABLED === "1" && /^0x[0-9a-fA-F]{40}$/.test(AAVE_ADDR.game);
const saved = typeof localStorage !== "undefined" ? localStorage.getItem("yield-mode") : null;
export const MODE: YieldMode = saved === "aave" && AAVE_AVAILABLE ? "aave" : "demo";
export function setMode(m: YieldMode) { localStorage.setItem("yield-mode", m); location.reload(); }

/** The party game (4-10 players) runs on the main game's token and vault: Zama's official USDT / cUSDT. */
export const PARTY_ADDR = (env.VITE_PARTY_GAME_ADDRESS ?? "") as Addr;
export const PARTY_DEPLOY_BLOCK = Number(env.VITE_PARTY_DEPLOY_BLOCK ?? 0);
export const PARTY_AVAILABLE = /^0x[0-9a-fA-F]{40}$/.test(PARTY_ADDR);

export const ADDR = MODE === "aave" ? AAVE_ADDR : MAIN_ADDR;
/** Stake token and confidential payout token names for the current mode. */
// The main game runs on Zama's official testnet cUSDT (VITE_TOKEN_SYMBOL=USDT); older builds used our own tUSD.
const MAIN_SYM: string = env.VITE_TOKEN_SYMBOL ?? "tUSD";
export const OFFICIAL_CUSDT = MAIN_SYM === "USDT";
export const SYM = MODE === "aave" ? "LINK" : MAIN_SYM;
export const CSYM = MODE === "aave" ? "cLINK" : OFFICIAL_CUSDT ? "cUSDT" : "ctUSD";
export const MODE_LABEL = MODE === "aave" ? "Real Aave yield (LINK)" : `Fast demo yield (${MAIN_SYM})`;

export const RPC_URL: string = env.VITE_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
// Optional relayer proxy; empty means the SDK talks to Zama's public Sepolia relayer directly.
export const RELAYER_URL: string = env.VITE_RELAYER_URL ?? "";
export const SUPABASE_URL: string = env.VITE_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY: string = env.VITE_SUPABASE_ANON_KEY ?? "";
export const DEPLOY_BLOCK = Number((MODE === "aave" ? env.VITE_AAVE_DEPLOY_BLOCK : env.VITE_DEPLOY_BLOCK) ?? 0);
export const GITHUB_URL = "https://github.com/Lakshmikanth-3/Impostr";
export const ETHERSCAN = "https://sepolia.etherscan.io";

export const isDeployed = () => /^0x[0-9a-fA-F]{40}$/.test(ADDR.game);

export const DISCLAIMER = "This project is not audited, endorsed or operated by Zama. Use at your own risk.";
