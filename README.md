<img src="frontend/public/logo.svg" alt="Impostr Yield logo: a face-down card with a question mark" width="120" />

# Imposter Yield

[![CI](https://github.com/Lakshmikanth-3/Impostr/actions/workflows/ci.yml/badge.svg)](https://github.com/Lakshmikanth-3/Impostr/actions/workflows/ci.yml) ![contract tests](https://img.shields.io/badge/contract%20tests-49%20passing-brightgreen) ![frontend tests](https://img.shields.io/badge/frontend%20tests-41%20passing-brightgreen) ![network](https://img.shields.io/badge/network-Sepolia-blue) ![license](https://img.shields.io/badge/license-MIT-lightgrey)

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
| Individual votes | encrypted input | Nobody | Never (but if only one player votes, or all votes match, the totals show it) |
| Winnings (ctUSD balance) | ERC-7984 `euint64` | That player | Never |

Payouts are sent as ERC-7984 confidential tokens (ctUSD). The game wraps the whole pot in one call and pays each player with an encrypted transfer, so the chain never shows an individual payout. One round's split can still be worked out from the public result, but each player's running ctUSD balance across rounds, and what they do with it afterwards, stays private.

## The party game (4-10 players)

The main way to play is the full party version of the imposter game, `ImposterParty`:

| Players | Imposters | Clue rounds before the 1st vote | Most vote rounds |
| --- | --- | --- | --- |
| 4 | 1 | 2 | 1 |
| 5-6 | 1 | 2 | 2 |
| 7 | 1 | 2 | 3 |
| 8 | 2 | 2 | 3 |
| 9-10 | 2 | 2 | 4 |

1. The host opens a room for 4-10 players (and can start early once 4 are in). The contract draws the imposters' seats (two at 8-10 players, never the same seat) and the word with encrypted on-chain randomness. Each player can decrypt only their own card.
2. Two clue rounds go around the table, one public word each.
3. Everyone still in seals an encrypted vote. Only the totals are opened, with a KMS decryption proof the contract checks. The most-voted player is out (a tie removes nobody), and only **their** role is revealed, again with a proof.
4. If an imposter is still in: one more clue round, then another vote.
5. The crew wins when every imposter is out; the imposters win if one is still in when the vote rounds run out. Everyone gets their stake back; the winners split the yield as encrypted **cUSDT** (Zama's official confidential USDT).

Full 10-player game on Sepolia: 2 imposters, a crew member voted out first, then both imposters caught in the next two votes ([settlement tx](https://sepolia.etherscan.io/tx/0x2bf73c085d0340002365d4308188e48e84e2132e90db0ce913a0cbdc5db05cc9)). That run used the first version, [0x8F41…D4C3](https://sepolia.etherscan.io/address/0x8F41587343af436FF92113C80529Fe5b062cD4C3).

Live contract: [`ImposterParty` 0xcbB22BB20237f8Cad2839F3Fc0C3076Db33541DA](https://sepolia.etherscan.io/address/0xcbB22BB20237f8Cad2839F3Fc0C3076Db33541DA), verified on Sourcify. It packs every vote total into one encrypted `uint64`, which halves the gas of a 10-player game (40.5M to 19.7M). Full 5-player game on it: [settlement tx](https://sepolia.etherscan.io/tx/0xfb65324f952d60c67854ecb3f499121d0f9c0c3ef11be129e45538662b485815) (crew won; each player decrypted their own cUSDT balance).

The original quick 4-player game (one clue round, one vote) is still on the Play page, with the choice of real Aave yield.

## Contracts

**The main game pays out in Zama's official testnet confidential USDT.** Stakes are the `USDTMock` token from [Zama's Sepolia token registry](https://docs.zama.org/protocol/protocol-apps/addresses/testnet/sepolia), and every payout is an encrypted transfer of the official `cUSDTMock` ERC-7984 wrapper (`0x4E7B06D78965594eB5EF5414c357ca21E1554491`), the same standard the bounty rewards are paid in. We checked its verified source: it is OpenZeppelin's `ERC7984ERC20Wrapper` with an owner denylist and pause switch, so `ImposterGame` works with it unchanged.


- `ImposterGame` – rooms, FHE dealing, encrypted voting, KMS-verified reveal, settlement
- `MockYieldVault` – ERC-4626 vault with an **accelerated testnet rate (0.5% per minute, for up to 20 minutes after the last deposit)**
- `TestUSD` – 6-decimal test token with a public faucet
- `ConfidentialTestUSD` – ERC-7984 wrapper of TestUSD (OpenZeppelin Confidential Contracts); all payouts are in ctUSD
- `Link6` – Aave's Sepolia test LINK in 6-decimal units, each backed by exactly 1e12 wei of LINK; its faucet mints through Aave's public faucet
- `AaveLinkVault` – ERC-4626 vault over LINK6 that lends stakes to **Aave V3 on Sepolia** as LINK; its assets are its aLINK balance, so the yield is real Aave interest
- `ConfidentialLink6` – ERC-7984 wrapper of LINK6; payouts in the Aave game are in cLINK

### Two yield sources

The app has a **Yield source** switch on the Play and Wallet pages. Each choice is its own `ImposterGame` contract with its own rooms:

| | Fast demo yield (USDT → official cUSDT) | Real Aave yield (LINK) |
| --- | --- | --- |
| Where stakes go | `MockYieldVault`, which pays a fixed accelerated rate from its own reserve | Aave V3 Pool, through `AaveLinkVault` |
| Yield | Simulated, large enough to see in a short round | Real Aave Sepolia interest; small over minutes, shown with 6 decimals |
| Test tokens | Public mint of Zama's registry USDTMock | LINK6 faucet, which mints through Aave's public Sepolia faucet |

**Why LINK and not USDC:** Aave's Sepolia USDC, USDT and DAI are all over their supply caps (USDC: about 4.98 billion supplied against a 2 billion cap), so Aave refuses new deposits of them. LINK has no cap. `ImposterGame` pays in encrypted 64-bit 6-decimal amounts, so 18-decimal LINK goes through `Link6`.

If Aave does not have enough cash to pay back the stakes at the reveal, the reveal transaction reverts and the room stays in the reveal stage. Nothing is lost; the reveal can be verified again later. There is no automatic refund in that case.

## Play

- **Live app:** https://impostr-yield.vercel.app
- **Demo without a wallet:** open the app and choose **Try demo** (clearly labelled as simulated)

### Play alone, no setup (for judges)

Open [Play](https://impostr-yield.vercel.app/play), connect a Sepolia wallet with about 0.002 test ETH, get test USDT from the Wallet page, and press **Play now with bots**. Bots take every other seat in a real party game on Sepolia: each one decrypts its own card, gives clues about its word, casts an encrypted vote, and runs the KMS-proof steps, so you only sign your own moves.

The bots are throwaway testnet wallets created and kept in your browser (`localStorage`). The first game asks you to send them a little test ETH for gas; later games reuse it, with a small top-up every few games. Your page holds their keys, so bot rooms are practice, not a game between strangers. How bots decide: [`botBrain.ts`](frontend/src/lib/botBrain.ts). How they play: [`bots.ts`](frontend/src/lib/bots.ts).

### Test a full round from the command line

A round needs 4 players. If you don't have 3 friends at hand, fill the other seats with bot wallets that play through real Sepolia transactions, real encryption and real encrypted votes:

1. In the app, connect MetaMask on Sepolia, open **My wallet** and press **Get 1,000 test USDT**. You need a little Sepolia ETH for gas, for example from [Google's Sepolia faucet](https://cloud.google.com/application/web3/faucet/ethereum/sepolia).
2. Under **Play with friends**, create a room and note its number from the room page.
3. On your computer (Node 20+):
   ```bash
   git clone https://github.com/Lakshmikanth-3/Impostr && cd Impostr && npm install
   npx hardhat vars set PRIVATE_KEY   # a testnet-only wallet with about 0.05 Sepolia ETH; it funds the 3 bots
   cd frontend && npm install
   npm run e2e -- --cusdt             # once: creates the 3 bot wallets, funds them and checks a full round
   npm run bots -- <room number>      # the bots join your room and play
   # Party rooms: npm run e2e:party -- 4 once, then npm run bots:party -- <room number> [bots]
   ```
4. Back in the browser, give your clue, vote, and press **Verify the result**. The bots give clues on their turn, seal random encrypted votes, and finish the reveal if you don't.

Add `--aave` to both commands to play the Aave LINK game (switch the app's **Yield source** too). The bots only ever see their own cards.

![Four players around the table](docs/assets/table-render.jpg)

## Sepolia deployment

| Contract | Address |
| --- | --- |
| ImposterGame | [0x7e2b974e002ce79A19981fff3b26Ee2Ac7131Cc0](https://sepolia.etherscan.io/address/0x7e2b974e002ce79A19981fff3b26Ee2Ac7131Cc0) |
| TestUSD (tUSD) | [0xF91b1443A2826e70C18ed87Cf6A2601c089c52B9](https://sepolia.etherscan.io/address/0xF91b1443A2826e70C18ed87Cf6A2601c089c52B9) |
| MockYieldVault | [0xAd06B5Ca0fB845b18C56Dba48094B4D2130A0f73](https://sepolia.etherscan.io/address/0xAd06B5Ca0fB845b18C56Dba48094B4D2130A0f73) |
| ConfidentialTestUSD (ctUSD, ERC-7984) | [0x568b68F518a0D6E643b756F73B2f8F155e157adc](https://sepolia.etherscan.io/address/0x568b68F518a0D6E643b756F73B2f8F155e157adc) |

Main game, official cUSDT (deployed at block 12301179):

| Contract | Address |
| --- | --- |
| ImposterGame (cUSDT) | [0x61a8E61BD22c513036f9883244B66d8211E1f03f](https://sepolia.etherscan.io/address/0x61a8E61BD22c513036f9883244B66d8211E1f03f) |
| MockYieldVault (USDT) | [0x99AA81613f845b1aAd8B04f91a8bd1a6b342Aa22](https://sepolia.etherscan.io/address/0x99AA81613f845b1aAd8B04f91a8bd1a6b342Aa22) |
| USDTMock (Zama registry, stake) | [0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0](https://sepolia.etherscan.io/address/0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0) |
| cUSDTMock (Zama registry, ERC-7984 payouts) | [0x4E7B06D78965594eB5EF5414c357ca21E1554491](https://sepolia.etherscan.io/address/0x4E7B06D78965594eB5EF5414c357ca21E1554491) |

Full round on it: [settlement tx](https://sepolia.etherscan.io/tx/0x9cef7c398209450fa3d54b85508a06af6bcb242ec4d0b29b73377205b0708108) (crew won, each crew member 5.180344 cUSDT, imposter 5.0, decrypted by each player).

Real-yield game (Aave V3, deployed at block 12300727):

| Contract | Address |
| --- | --- |
| ImposterGame (Aave LINK) | [0xFa1bca55b1cBB3C8d07019Eb157990449dDfE43b](https://sepolia.etherscan.io/address/0xFa1bca55b1cBB3C8d07019Eb157990449dDfE43b) |
| Link6 (LINK, stake token) | [0x573091cd641ab87b296a8017e2Cae157198358eB](https://sepolia.etherscan.io/address/0x573091cd641ab87b296a8017e2Cae157198358eB) |
| AaveLinkVault | [0x0db6d90fd4c52b3a28472Cf55aa77AE312170eE0](https://sepolia.etherscan.io/address/0x0db6d90fd4c52b3a28472Cf55aa77AE312170eE0) |
| ConfidentialLink6 (cLINK, ERC-7984) | [0xFe32C58DB89DF6C8A8D097220F8808418649d05A](https://sepolia.etherscan.io/address/0xFe32C58DB89DF6C8A8D097220F8808418649d05A) |
| Aave V3 Pool | [0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951](https://sepolia.etherscan.io/address/0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951) |

An earlier USDC version (`AaveYieldVault`, `ConfidentialAaveUSDC`, `ImposterGameAave` in `deployments/sepolia`) is deployed but unused, because Aave refuses USDC deposits.

The first game (our own tUSD/ctUSD tokens, deployed at block 12296430) is the first table above, kept for reference; the app no longer uses it. All ten of our contracts are source-verified on [Sourcify](https://sourcify.dev/server/v2/contract/11155111/0x7e2b974e002ce79A19981fff3b26Ee2Ac7131Cc0) (`node scripts/verify-sourcify.mjs`).

A full 4-player round has been run on Sepolia with the real relayer and KMS proof: [settlement transaction](https://sepolia.etherscan.io/tx/0x5046be12d65fa874472ceaaeb7d9b6e856471b0ccb792797b21e7b4c1cf602b6) (room 2: encrypted cards, encrypted votes, crew win, private ctUSD payouts).

Full test report: [docs/TESTING.md](docs/TESTING.md).

End-to-end round on real Sepolia: `cd frontend && npm run e2e` (spends test gas from the `PRIVATE_KEY` wallet; add `-- --check` for a free relayer check, or `-- --aave` to play the round in the Aave LINK game).

## Code quality

| Check | Command | What it covers |
| --- | --- | --- |
| Contract tests | `npm test` | 49 tests in FHEVM mock mode: every phase, ties, eliminations, both win conditions, 4/7/8/10-player deals, card privacy, packed-tally edge cases, tampered KMS proofs, Aave cash shortage, vault solvency over 20 days of games |
| Gas report | `npx hardhat test test/PartyGas.ts` | Per-step gas for a 10-player party game (19.8M total, down from 40.5M) |
| Solidity lint | `npm run lint:sol` | solhint recommended rules, custom errors only |
| Frontend unit tests | `cd frontend && npm test` | 41 vitest tests; bot clues and votes, rules, word list and error names are checked against the Solidity source so the UI can't drift from the contract |
| Frontend lint + types | `cd frontend && npm run lint && npm run build` | oxlint (0 warnings) and strict TypeScript |
| Sepolia end-to-end | `cd frontend && npm run e2e:party` | Real encryption, relayer and KMS proofs with up to 10 wallets |

CI runs all of the offline checks on every push ([workflow](.github/workflows/ci.yml)). How the pieces fit: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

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
