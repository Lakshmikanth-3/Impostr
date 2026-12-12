import { createContext, useContext } from "react";
import { JsonRpcProvider, type Eip1193Provider, type JsonRpcSigner } from "ethers";
import { RPC_URL, SEPOLIA_ID } from "./config";

type Eth = Eip1193Provider & { on?: (e: string, f: (...a: unknown[]) => void) => void; removeListener?: (e: string, f: (...a: unknown[]) => void) => void };
declare global { interface Window { ethereum?: Eth } }

export const readProvider = new JsonRpcProvider(RPC_URL, SEPOLIA_ID, { staticNetwork: true, pollingInterval: 2000 });

export type Wallet = {
  address?: string;
  chainId?: number;
  hasWallet: boolean;
  onSepolia: boolean;
  connecting: boolean;
  connect: () => Promise<void>;
  switchToSepolia: () => Promise<void>;
  disconnect: () => void;
  getSigner: () => Promise<JsonRpcSigner>;
};

export const WalletCtx = createContext<Wallet | null>(null);

export function useWallet() {
  const w = useContext(WalletCtx);
  if (!w) throw new Error("useWallet outside WalletProvider");
  return w;
}
