// All deployment settings come from Vite env vars (see frontend/.env.example).
const env = import.meta.env;

export const SEPOLIA_ID = 11155111;
export const SEPOLIA_HEX = "0xaa36a7";

export const ADDR = {
  game: (env.VITE_GAME_ADDRESS ?? "") as `0x${string}`,
  token: (env.VITE_TOKEN_ADDRESS ?? "") as `0x${string}`,
  vault: (env.VITE_VAULT_ADDRESS ?? "") as `0x${string}`,
  cToken: (env.VITE_CTOKEN_ADDRESS ?? "") as `0x${string}`,
};

export const RPC_URL: string = env.VITE_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
// Relayer requests go through our own proxy so the Zama API key never reaches the browser.
export const RELAYER_URL: string = env.VITE_RELAYER_URL ?? "";
export const SUPABASE_URL: string = env.VITE_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY: string = env.VITE_SUPABASE_ANON_KEY ?? "";
export const DEPLOY_BLOCK = Number(env.VITE_DEPLOY_BLOCK ?? 0);
export const GITHUB_URL = "https://github.com/Lakshmikanth-3/Impostr";
export const ETHERSCAN = "https://sepolia.etherscan.io";

export const isDeployed = () => /^0x[0-9a-fA-F]{40}$/.test(ADDR.game);

export const DISCLAIMER = "This project is not audited, endorsed or operated by Zama. Use at your own risk.";
