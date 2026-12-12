# Impostr Yield · frontend

React + Vite app for the Impostr Yield game on Sepolia.

```bash
cd frontend
npm install
cp .env.example .env   # fill in the quick game's addresses, RPC and Supabase keys
npm run dev            # http://localhost:5173
```

The party game's addresses are committed in `src/lib/party.deployment.json`. The landing page,
info pages and the simulated demo (`/#/demo`) work with no wallet.

- `src/lib/party.ts`: the main 4-10 player game (cUSDT stakes, encrypted votes, proof-checked results)
- `src/lib/game.ts`: the quick Aave game and transaction helpers
- `src/lib/bots.ts`: practice bots
- `src/lib/zama.ts`: Zama SDK, memory-only storage for decrypted values
- `src/lib/profiles.ts`: wallet-signed names and characters (Supabase)
- `src/pages/`: all screens

This project is not audited, endorsed or operated by Zama. Use at your own risk.
