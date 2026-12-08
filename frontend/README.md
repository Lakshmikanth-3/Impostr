# Imposter Yield! · frontend

React + Vite app for the Imposter Yield game on Sepolia.

```bash
cd frontend
npm install
cp .env.example .env   # fill in contract addresses, relayer URL, Supabase keys
npm run dev            # http://localhost:5173
```

Without contract addresses the app still runs: the landing page, info pages and the
simulated demo (`/#/demo`) work with no wallet.

- `src/lib/game.ts`: contract calls (rooms, encrypted vote, proof-checked reveal)
- `src/lib/zama.ts`: Zama SDK, memory-only storage for decrypted values
- `src/lib/profiles.ts`: wallet-signed names and characters (Supabase)
- `src/pages/`: all screens

This project is not audited, endorsed or operated by Zama. Use at your own risk.
