import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { BrowserProvider } from "ethers";
import { RPC_URL, SEPOLIA_HEX, SEPOLIA_ID } from "../lib/config";
import { WalletCtx, type Wallet } from "../lib/wallet";

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string>();
  const [chainId, setChainId] = useState<number>();
  const [connecting, setConnecting] = useState(false);
  // Wallet extensions (especially when locked) can inject window.ethereum after the first render,
  // so look again when they announce themselves instead of telling the user to install one.
  const [eth, setEth] = useState(() => (typeof window !== "undefined" ? window.ethereum : undefined));
  useEffect(() => {
    if (eth) return;
    const found = () => { if (window.ethereum) setEth(window.ethereum); };
    window.addEventListener("ethereum#initialized", found, { once: true });
    window.addEventListener("eip6963:announceProvider", found);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const t = setTimeout(found, 1500);
    return () => { window.removeEventListener("ethereum#initialized", found); window.removeEventListener("eip6963:announceProvider", found); clearTimeout(t); };
  }, [eth]);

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
    const p = new BrowserProvider(eth);
    p.pollingInterval = 1500; // notice a mined transaction sooner than the 4 s default
    return p.getSigner();
  }, [eth]);

  const value = useMemo<Wallet>(() => ({
    address, chainId, hasWallet: !!eth, onSepolia: chainId === SEPOLIA_ID, connecting,
    connect, switchToSepolia, disconnect: () => setAddress(undefined), getSigner,
  }), [address, chainId, eth, connecting, connect, switchToSepolia, getSigner]);

  return <WalletCtx.Provider value={value}>{children}</WalletCtx.Provider>;
}

