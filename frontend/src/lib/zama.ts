// One Zama SDK instance per connected wallet. Decrypted values live only in memory
// (MemoryStorage): card secrets are never written to localStorage, IndexedDB, logs or URLs.
import { MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { createConfig } from "@zama-fhe/sdk/ethers";
import { web } from "@zama-fhe/sdk/web";
import { sepolia, type FheChain } from "@zama-fhe/sdk/chains";
import { RELAYER_URL, RPC_URL } from "./config";

let cached: { key: string; sdk: ZamaSDK } | undefined;

export function getZama(address: string): ZamaSDK {
  const key = address.toLowerCase();
  if (cached?.key === key) return cached.sdk;
  if (!window.ethereum) throw new Error("No wallet found.");
  const chain = { ...sepolia, network: RPC_URL, ...(RELAYER_URL ? { relayerUrl: RELAYER_URL } : {}) } as const satisfies FheChain;
  const storage = new MemoryStorage();
  const config = createConfig({
    chains: [chain],
    ethereum: window.ethereum as never,
    relayers: { [chain.id]: web() },
    storage,
    permitStorage: storage,
    telemetry: "off",
  });
  cached = { key, sdk: new ZamaSDK(config) };
  return cached.sdk;
}
