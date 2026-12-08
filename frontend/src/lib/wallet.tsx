import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BrowserProvider, JsonRpcProvider, type Eip1193Provider, type JsonRpcSigner } from "ethers";
import { RPC_URL, SEPOLIA_HEX, SEPOLIA_ID } from "./config";

type Eth = Eip1193Provider & { on?: (e: string, f: (...a: unknown[]) => void) => void; removeListener?: (e: string, f: (...a: unknown[]) => void) => void };
declare global { interface Window { ethereum?: Eth } }

export const readProvider = new JsonRpcProvider(RPC_URL, SEPOLIA_ID, { staticNetwork: true });

type Wallet = {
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

const Ctx = createContext<Wallet | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string>();
  const [chainId, setChainId] = useState<number>();
  const [connecting, setConnecting] = useState(false);
  const eth = typeof window !== "undefined" ? window.ethereum : undefined;

  useEffect(() => {
    if (!eth?.on) return;
    const onAcc = (a: unknown) => setAddress((a as string[])[0]);
    const onChain = (c: unknown) => setChainId(Number(c));
    eth.on("accountsChanged", onAcc);
    eth.on("chainChanged", onChain);
    // Restore an already-authorised session without prompting.
    eth.request({ method: "eth_accounts" }).then((a) => setAddress((a as string[])[0])).catch(() => {});
    eth.request({ method: "eth_chainId" }).then((c) => setChainId(Number(c))).catch(() => {});
    return () => { eth.removeListener?.("accountsChanged", onAcc); eth.removeListener?.("chainChanged", onChain); };
  }, [eth]);

  const connect = useCallback(async () => {
    if (!eth) throw new Error("No wallet found. Install MetaMask or another Ethereum wallet.");
    setConnecting(true);
    try {
      const a = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      setAddress(a[0]);
      setChainId(Number(await eth.request({ method: "eth_chainId" })));
    } finally { setConnecting(false); }
  }, [eth]);

  const switchToSepolia = useCallback(async () => {
    if (!eth) return;
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: SEPOLIA_HEX }] });
    } catch (e) {
      if ((e as { code?: number }).code !== 4902) throw e;
      await eth.request({ method: "wallet_addEthereumChain", params: [{ chainId: SEPOLIA_HEX, chainName: "Sepolia", nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 }, rpcUrls: [RPC_URL], blockExplorerUrls: ["https://sepolia.etherscan.io"] }] });
    }
  }, [eth]);

  const getSigner = useCallback(async () => {
    if (!eth) throw new Error("No wallet found.");
    return new BrowserProvider(eth).getSigner();
  }, [eth]);

  const value = useMemo<Wallet>(() => ({
    address, chainId, hasWallet: !!eth, onSepolia: chainId === SEPOLIA_ID, connecting,
    connect, switchToSepolia, disconnect: () => setAddress(undefined), getSigner,
  }), [address, chainId, eth, connecting, connect, switchToSepolia, getSigner]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet() {
  const w = useContext(Ctx);
  if (!w) throw new Error("useWallet outside WalletProvider");
  return w;
}
