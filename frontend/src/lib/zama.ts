// One Zama SDK instance per connected wallet. Decrypted values live only in memory
// (MemoryStorage): card secrets are never written to localStorage, IndexedDB, logs or URLs.
import { MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { createConfig } from "@zama-fhe/sdk/ethers";
import { web } from "@zama-fhe/sdk/web";
import { sepolia, type FheChain } from "@zama-fhe/sdk/chains";
import type { Signer } from "ethers";
import { RELAYER_URL, RPC_URL } from "./config";

let cached: { key: string; sdk: ZamaSDK } | undefined;
const local = new Map<string, { signer: Signer; sdk?: ZamaSDK }>();

/** Registers a key held by this page (a practice bot) so getZama signs with it instead of the browser wallet. */
export function registerLocalSigner(address: string, signer: Signer) {
  const key = address.toLowerCase();
  if (!local.has(key)) local.set(key, { signer });
}

export function getZama(address: string): ZamaSDK {
  const key = address.toLowerCase();
  const bot = local.get(key);
  if (bot) return (bot.sdk ??= build({ signer: bot.signer }));
  if (cached?.key === key) return cached.sdk;
  if (!window.ethereum) throw new Error("No wallet found.");
  cached = { key, sdk: build({ ethereum: window.ethereum as never }) };
  return cached.sdk;
}

function build(wallet: { ethereum: never } | { signer: Signer }): ZamaSDK {
  const chain = { ...sepolia, network: RPC_URL, ...(RELAYER_URL ? { relayerUrl: RELAYER_URL } : {}) } as const satisfies FheChain;
  const storage = new MemoryStorage();
  const config = createConfig({
    chains: [chain],
    ...wallet,
    // On a busy computer the encryption worker can need longer than the default 10 s to start. If it is given up
    // on, encryption runs on the page itself and freezes it, so wait longer.
    relayers: { [chain.id]: web({ offloadTimeouts: { spawn: 90_000 } }) },
    storage,
    permitStorage: storage,
    telemetry: "off",
  });
  return new ZamaSDK(config);
}

const warmed = new WeakSet<ZamaSDK>();
/**
 * Downloads the encryption keys and starts the worker before the vote, so sealing a vote is quick.
 * It encrypts a throwaway 0 that is never sent to the game.
 */
export async function warmEncryption(address: string, contractAddress: string) {
  const sdk = getZama(address);
  if (warmed.has(sdk)) return;
  warmed.add(sdk);
  await sdk.encrypt({ values: [{ type: "euint8", value: 0n }], contractAddress: contractAddress as `0x${string}`, userAddress: address as `0x${string}` })
    .catch(() => { warmed.delete(sdk); }); // only a head start: the vote itself reports real problems
}
