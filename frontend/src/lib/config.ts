import party from "./party.deployment.json";

// The party game's addresses are public and committed in party.deployment.json, written by `npm run deploy:party`, so
// the site always uses the contract its code was written for. Everything else comes from Vite env vars (.env.example).
const env = import.meta.env;

export const SEPOLIA_ID = 11155111;
export const SEPOLIA_HEX = "0xaa36a7";

type Addr = `0x${string}`;
const MAIN_ADDR = {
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

/** The main game (4-10 players): stakes and payouts are both Zama's official testnet cUSDT (ERC-7984). */
export const PARTY_ADDR = party.game as Addr;
export const PARTY_DEPLOY_BLOCK = party.block;
export const PARTY_AVAILABLE = /^0x[0-9a-fA-F]{40}$/.test(PARTY_ADDR);
export const CUSDT_ADDR = MAIN_ADDR.cToken;
/** Mints free cUSDT in one transaction. */
export const FAUCET_ADDR = party.faucet as Addr;
export const CUSDT = "cUSDT";

/** The quick 4-player game lends its stakes to Aave V3 on Sepolia and pays the real interest. Its stake token is
 *  LINK6: Aave's test LINK in 6-decimal units (Aave's Sepolia stablecoins are over their supply caps). */
export const ADDR = AAVE_ADDR;
export const QUICK_AVAILABLE = env.VITE_AAVE_ENABLED === "1" && /^0x[0-9a-fA-F]{40}$/.test(AAVE_ADDR.game);
export const SYM = "LINK";
export const CSYM = "cLINK";
export const DEPLOY_BLOCK = Number(env.VITE_AAVE_DEPLOY_BLOCK ?? 0);

/** Earlier deployments of our games. Their settled rounds still count on the leaderboard. */
export const PAST_PARTY = { address: "0xcbB22BB20237f8Cad2839F3Fc0C3076Db33541DA", block: 12311402 };
export const PAST_QUICK = { address: MAIN_ADDR.game, block: Number(env.VITE_DEPLOY_BLOCK ?? 0) };

export const RPC_URL: string = env.VITE_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
// Optional relayer proxy; empty means the SDK talks to Zama's public Sepolia relayer directly.
export const RELAYER_URL: string = env.VITE_RELAYER_URL ?? "";
export const SUPABASE_URL: string = env.VITE_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY: string = env.VITE_SUPABASE_ANON_KEY ?? "";
export const GITHUB_URL = "https://github.com/Lakshmikanth-3/Impostr";
export const ETHERSCAN = "https://sepolia.etherscan.io";

export const isDeployed = () => PARTY_AVAILABLE;

export const DISCLAIMER = "This project is not audited, endorsed or operated by Zama. Use at your own risk.";
