# Imposter Yield

Find the imposter. Risk nothing. Win the yield.

> **Disclaimer:** This project is not audited, endorsed or operated by Zama. Use at your own risk.

A 4-player onchain social deduction game on the Zama Protocol (FHEVM). The imposter seat, the secret word, each player's card and every vote are FHE-encrypted. Stakes earn yield in an ERC-4626 vault; everyone gets their principal back and the winning side splits the yield.

## What's encrypted

| Value | Type | Who can decrypt | Public when |
| --- | --- | --- | --- |
| Imposter seat | `euint8` | Contract only | At reveal |
| Word index | `euint8` | Contract only | At reveal |
| Each card | `euint8` | That seat's player | At reveal |
| Vote totals | `euint8` | Contract only | At reveal (totals only) |
| Individual votes | encrypted input | Nobody | Never |
| Winnings (ctUSD balance) | ERC-7984 `euint64` | That player | Never |

Payouts are sent as ERC-7984 confidential tokens (ctUSD). The game wraps the whole pot in one call and pays each player with an encrypted transfer, so the chain never shows an individual payout. One round's split can still be worked out from the public result, but each player's running ctUSD balance across rounds, and what they do with it afterwards, stays private.

## Contracts

- `ImposterGame` – rooms, FHE dealing, encrypted voting, KMS-verified reveal, settlement
- `MockYieldVault` – ERC-4626 vault with an **accelerated testnet rate (0.5% per minute)**
- `TestUSD` – 6-decimal test token with a public faucet
- `ConfidentialTestUSD` – ERC-7984 wrapper of TestUSD (OpenZeppelin Confidential Contracts); all payouts are in ctUSD

## Play

- **Live app:** https://imposter-yield.vercel.app
- **Demo without a wallet:** open the app and choose **Try demo** (clearly labelled as simulated)

![Four players around the table](docs/assets/table-render.jpg)

## Sepolia deployment

| Contract | Address |
| --- | --- |
| ImposterGame | [0x7e2b974e002ce79A19981fff3b26Ee2Ac7131Cc0](https://sepolia.etherscan.io/address/0x7e2b974e002ce79A19981fff3b26Ee2Ac7131Cc0) |
| TestUSD (tUSD) | [0xF91b1443A2826e70C18ed87Cf6A2601c089c52B9](https://sepolia.etherscan.io/address/0xF91b1443A2826e70C18ed87Cf6A2601c089c52B9) |
| MockYieldVault | [0xAd06B5Ca0fB845b18C56Dba48094B4D2130A0f73](https://sepolia.etherscan.io/address/0xAd06B5Ca0fB845b18C56Dba48094B4D2130A0f73) |
| ConfidentialTestUSD (ctUSD, ERC-7984) | [0x568b68F518a0D6E643b756F73B2f8F155e157adc](https://sepolia.etherscan.io/address/0x568b68F518a0D6E643b756F73B2f8F155e157adc) |

Deployed at block 12296430. Source verified on [Sourcify](https://sourcify.dev/server/v2/contract/11155111/0x7e2b974e002ce79A19981fff3b26Ee2Ac7131Cc0) (`node scripts/verify-sourcify.mjs`).

A full 4-player round has been run on Sepolia with the real relayer and KMS proof: [settlement transaction](https://sepolia.etherscan.io/tx/0x5046be12d65fa874472ceaaeb7d9b6e856471b0ccb792797b21e7b4c1cf602b6) (room 2: encrypted cards, encrypted votes, crew win, private ctUSD payouts).

Full test report: [docs/TESTING.md](docs/TESTING.md).

End-to-end round on real Sepolia: `cd frontend && npm run e2e` (spends test gas from the `PRIVATE_KEY` wallet; add `-- --check` for a free relayer check).

## Frontend

React + Vite app in [frontend/](frontend/): landing page, player setup with 8 original characters, create/join rooms, secret card decryption, clues, encrypted voting, a reveal that is shown only after the contract has checked the decryption proof, leaderboard and profile built from on-chain events, and a private ctUSD wallet view.

- Decrypted cards stay in memory only: never in storage, logs or URLs.
- Sepolia uses Zama's open testnet relayer, which needs no API key. [supabase/functions/relayer](supabase/functions/relayer) is an optional proxy that keeps a key server-side if one is used.
- Player names and characters are cosmetic, wallet-signed and stored in Supabase ([supabase/schema.sql](supabase/schema.sql)); if it is unreachable, a character is derived from the address.

```bash
npm run frontend        # http://localhost:5173 (use --port to change)
```

## Setup

```bash
npm install
npm run compile
npm test
```

Deploy to Sepolia:

```bash
npx hardhat vars set MNEMONIC
npx hardhat vars set INFURA_API_KEY
npx hardhat vars set ETHERSCAN_API_KEY
npm run deploy:sepolia   # also writes frontend/.env.local with the addresses
```

Then copy `frontend/.env.example` values for the relayer proxy and Supabase into `frontend/.env.local`.

See [docs/PRD.md](docs/PRD.md) for the full design.

## License

MIT
