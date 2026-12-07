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

## Contracts

- `ImposterGame` – rooms, FHE dealing, encrypted voting, KMS-verified reveal, settlement
- `MockYieldVault` – ERC-4626 vault with an **accelerated testnet rate (0.5% per minute)**
- `TestUSD` – 6-decimal test token with a public faucet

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
npm run deploy:sepolia
```

See [docs/PRD.md](docs/PRD.md) for the full design.

## License

MIT
