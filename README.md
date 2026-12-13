<img src="frontend/public/logo.svg" alt="Impostr Yield logo: a face-down card with a question mark" width="120" />

# Impostr Yield

[![CI](https://github.com/Lakshmikanth-3/Impostr/actions/workflows/ci.yml/badge.svg)](https://github.com/Lakshmikanth-3/Impostr/actions/workflows/ci.yml) ![contract tests](https://img.shields.io/badge/contract%20tests-55%20passing-brightgreen) ![frontend tests](https://img.shields.io/badge/frontend%20tests-44%20passing-brightgreen) ![network](https://img.shields.io/badge/network-Sepolia-blue) ![license](https://img.shields.io/badge/license-MIT-lightgrey)

Find the imposter. Risk nothing. Win the yield.

> **Disclaimer:** This project is not audited, endorsed or operated by Zama. Use at your own risk.

A 4-10 player onchain social deduction game on the Zama Protocol (FHEVM). The imposter seats, the secret word, each player's card, every vote, every stake and every payout are FHE-encrypted. Players stake **cUSDT**, Zama's official testnet confidential USDT (ERC-7984). Everyone gets their stake back and the winning side splits the yield, also in cUSDT. No public USDT is used in the game.

## What's encrypted

| Value | Type | Who can decrypt | Public when |
| --- | --- | --- | --- |
| Imposter seats | `euint8` | Contract only | One role when that player is voted out; the rest at the end |
| Word index | `euint8` | Contract only | At the end |
| Each card | `euint8` | That seat's player | Never as a card (roles and word are shown as above) |
| Vote totals | packed `euint64` | Contract only | After each vote (totals only) |
| Individual votes | encrypted input | Nobody | Never (but if only one player votes, or all votes match, the totals show it) |
| Stake transfers | ERC-7984 `euint64` | That player and the game | Never as a transfer amount; the room's stake size is public |
| Payouts and cUSDT balance | ERC-7984 `euint64` | That player | Never |

**Both sides of the money are confidential.** Joining calls `confidentialTransferFrom` on cUSDT and settling sends an encrypted transfer to each player, so the block explorer never shows an amount.

**Honest limits.** A room's stake size is public, because players have to agree on it, so a round's split can be worked out from the public result. What stays private is each player's running cUSDT balance and what they do with it. An ERC-7984 transfer moves zero instead of failing when the sender's balance is too low, so the contract keeps an encrypted "paid" flag for each seat: an unfunded seat can play but is paid nothing, and nobody can decrypt the flag.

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
5. The crew wins when every imposter is out; the imposters win if one is still in when the vote rounds run out. Everyone gets their stake back; the winners split the yield. Both are paid in encrypted **cUSDT**.

Live contract: [`ImposterParty` 0x7EC4C3F4B9D9e8944B496d712027C6979E561e48](https://sepolia.etherscan.io/address/0x7EC4C3F4B9D9e8944B496d712027C6979E561e48), verified on Sourcify. Full games on it:

- 10 players, 2 imposters: a crew member was voted out first, then both imposters in the next two votes; crew won ([settlement](https://sepolia.etherscan.io/tx/0xd0caab9fc00d87a746b0857cfb0036f5b6a2d6946a6a64afcc598089977408cf))
- 4 players, crew won: [encrypted stake](https://sepolia.etherscan.io/tx/0xbe5f5d1cbd4205357d2c400fe5ffb9d8569c6d7a92da1880c2eaf32b07cf74bb), [encrypted vote](https://sepolia.etherscan.io/tx/0xf9704aaca86e6c86aa70f1a6d178af2cddbd49701d453675ee7038697fa35cf4), [settlement with encrypted payouts](https://sepolia.etherscan.io/tx/0xbab06596389456dd300d18ed3038406dd7e10b3d998f768adeb762f0320ab1a2)
- 4 players, crew won (the game in the demo video): [encrypted stake](https://sepolia.etherscan.io/tx/0xf32b0dc887b5ed698f6a701abf16c9bdf1b84673cd9fa6563afc2420901fe6c5), [encrypted vote](https://sepolia.etherscan.io/tx/0x75def60b9f987020539d26b56a4c5e23dcdf732a0f08aa1bfabe4b8c614c19f3), [settlement with encrypted payouts](https://sepolia.etherscan.io/tx/0xbe79cb3df9f17116b3982aa7cc9cb34573f2b790a5a54c48c53c1ba97a985efd)
- 4 players, crew won: [encrypted stake](https://sepolia.etherscan.io/tx/0x85e2901478126f8a30db03bb338dce1970e57b3d7de41ef38fa4f45a4a823064), [encrypted vote](https://sepolia.etherscan.io/tx/0x702ecb3c75a1248b4ebcd7e64bbf4c014bd1e0272d3fde69a1d934d92bd1c0d6), [settlement with encrypted payouts](https://sepolia.etherscan.io/tx/0xed0d93a8e29e5490e92872215f43fd0a020b757dbf3599009b84558f383e80b9)

It packs every vote total into one encrypted `uint64`, which halved the gas of a 10-player game. The yield is **simulated**: a fixed accelerated testnet rate (0.5% of the stakes per minute, for up to 20 minutes after the last join), paid from a reserve in the contract.

The original quick 4-player game (one clue round, one vote) is also on the Play page. It stakes test LINK and earns **real Aave V3 interest**.

## Contracts

- `ImposterParty` - the main game: rooms, cUSDT stakes, FHE dealing, encrypted voting, KMS-verified results, confidential payouts, yield reserve
- `ConfidentialFaucet` - gives 1,000 test cUSDT in one transaction
- `ImposterGame` - the quick 4-player game
- `Link6` - Aave's Sepolia test LINK in 6-decimal units, each backed by exactly 1e12 wei of LINK; its faucet mints through Aave's public faucet
- `AaveLinkVault` - ERC-4626 vault over LINK6 that lends stakes to **Aave V3 on Sepolia** as LINK; its assets are its aLINK balance, so the yield is real Aave interest
- `ConfidentialLink6` - ERC-7984 wrapper of LINK6; payouts in the Aave game are in cLINK
- `MockYieldVault`, `TestUSD`, `ConfidentialTestUSD` - used by earlier deployments and tests

The main game's token is the official `cUSDTMock` from [Zama's Sepolia token registry](https://docs.zama.org/protocol/protocol-apps/addresses/testnet/sepolia) (`0x4E7B06D78965594eB5EF5414c357ca21E1554491`). Its verified source is OpenZeppelin's `ERC7984ERC20Wrapper` with an owner denylist and a pause switch.

**Why the explorer says "cUSDTMock".** That is the on-chain symbol of Zama's own Sepolia test cUSDT. You can check that it is the official token:

| Check | Where |
| --- | --- |
| Zama's docs list it as "Confidential USDT (Mock)", `cUSDTMock`, at the same address | [Sepolia addresses, Confidential wrappers](https://docs.zama.org/protocol/protocol-apps/addresses/testnet/sepolia) |
| Zama's on-chain Wrappers Registry registered it | [Registration transaction](https://sepolia.etherscan.io/tx/0xf1960d51fa7d63df8d20490f5a751f2689cba33af3967ea77be5583ce1df67f4) |
| The registry's `isConfidentialTokenValid(cUSDTMock)` returns `true` | [Wrappers Registry](https://eth-sepolia.blockscout.com/address/0x2f0750Bbb0A246059d80e94c454586a7F27a128e?tab=read_proxy) |
| Our game's `cToken()` returns that same address | [ImposterParty](https://eth-sepolia.blockscout.com/address/0x7EC4C3F4B9D9e8944B496d712027C6979E561e48?tab=read_contract) |

### Two games, two yield sources

| | Party game (main, 4-10 players) | Quick game (4 players) |
| --- | --- | --- |
| Stake | cUSDT, encrypted transfer | LINK6, public transfer |
| Payout | cUSDT, encrypted transfer | cLINK, encrypted transfer |
| Yield | Simulated, from the contract's own reserve; large enough to see in a short game | Real Aave Sepolia interest; small over minutes, shown with 6 decimals |
| Free test tokens | One-click cUSDT faucet | LINK6 faucet, which mints through Aave's public faucet |

**Why LINK and not USDC:** Aave's Sepolia USDC, USDT and DAI are all over their supply caps (USDC: about 4.98 billion supplied against a 2 billion cap), so Aave refuses new deposits of them. LINK has no cap. `ImposterGame` pays in encrypted 64-bit 6-decimal amounts, so 18-decimal LINK goes through `Link6`.

If Aave does not have enough cash to pay back the stakes at the reveal, the reveal transaction reverts and the room stays in the reveal stage. Nothing is lost; the reveal can be verified again later. There is no automatic refund in that case.

## Play

- **Live app:** https://impostr-yield.vercel.app
- **Demo without a wallet:** open the app and choose **Try demo** (clearly labelled as simulated)

### Play alone, no setup (for judges)

Open [Play](https://impostr-yield.vercel.app/#/play), connect a Sepolia wallet with a little test ETH (it pays gas for you and the bots; your wallet shows the exact amount), and press **Play now with bots**. If you have no cUSDT yet, the app gets you 1,000 free test cUSDT first. Bots take every other seat in a real party game on Sepolia: each one decrypts its own card, gives clues about its word, casts an encrypted vote, and runs the KMS-proof steps, so you only sign your own moves.

The bots are throwaway testnet wallets created and kept in your browser (`localStorage`). The first game asks you to send them a little test ETH for gas; later games reuse it, with a small top-up every few games. Your page holds their keys, so bot rooms are practice, not a game between strangers. How bots decide: [`botBrain.ts`](frontend/src/lib/botBrain.ts). How they play: [`bots.ts`](frontend/src/lib/bots.ts).

### Test a full round from the command line

A game needs 4 players. If you don't have 3 friends at hand, fill the other seats with bot wallets that play through real Sepolia transactions, real encryption and real encrypted votes:

1. In the app, connect MetaMask on Sepolia, open **Wallet** and press **Get 1,000 test cUSDT**. You need a little Sepolia ETH for gas, for example from [Google's Sepolia faucet](https://cloud.google.com/application/web3/faucet/ethereum/sepolia).
2. Under **Play with friends**, create a room and note its number from the room page.
3. On your computer (Node 20+):
   ```bash
   git clone https://github.com/Lakshmikanth-3/Impostr && cd Impostr && npm install
   npx hardhat vars set PRIVATE_KEY   # a testnet-only wallet with about 0.05 Sepolia ETH; it funds the bots
   cd frontend && npm install
   npm run e2e:party -- 4                     # once: creates the bot wallets, funds them and plays a full game
   npm run bots:party -- <room number> [bots] # the bots join your room and play
   ```
4. Back in the browser, give your clue, vote, and press **Verify the result**. The bots give clues on their turn, seal random encrypted votes, and finish the proof steps if you don't.

For the quick Aave LINK game, use `npm run e2e -- --aave` and `npm run bots -- <room number> --aave`. The bots only ever see their own cards.

![Four players around the table](docs/assets/table-render.jpg)

## Sepolia deployment

Main game, cUSDT stakes and payouts (deployed at block 12324495):

| Contract | Address |
| --- | --- |
| ImposterParty | [0x7EC4C3F4B9D9e8944B496d712027C6979E561e48](https://sepolia.etherscan.io/address/0x7EC4C3F4B9D9e8944B496d712027C6979E561e48) |
| ConfidentialFaucet | [0x6bE1753de0CDe8eF59B7D70304Ffd6eea11e3e8E](https://sepolia.etherscan.io/address/0x6bE1753de0CDe8eF59B7D70304Ffd6eea11e3e8E) |
| cUSDTMock (Zama registry, ERC-7984) | [0x4E7B06D78965594eB5EF5414c357ca21E1554491](https://sepolia.etherscan.io/address/0x4E7B06D78965594eB5EF5414c357ca21E1554491) |

Real-yield game (Aave V3, deployed at block 12300727):

| Contract | Address |
| --- | --- |
| ImposterGame (Aave LINK) | [0xFa1bca55b1cBB3C8d07019Eb157990449dDfE43b](https://sepolia.etherscan.io/address/0xFa1bca55b1cBB3C8d07019Eb157990449dDfE43b) |
| Link6 (LINK, stake token) | [0x573091cd641ab87b296a8017e2Cae157198358eB](https://sepolia.etherscan.io/address/0x573091cd641ab87b296a8017e2Cae157198358eB) |
| AaveLinkVault | [0x0db6d90fd4c52b3a28472Cf55aa77AE312170eE0](https://sepolia.etherscan.io/address/0x0db6d90fd4c52b3a28472Cf55aa77AE312170eE0) |
| ConfidentialLink6 (cLINK, ERC-7984) | [0xFe32C58DB89DF6C8A8D097220F8808418649d05A](https://sepolia.etherscan.io/address/0xFe32C58DB89DF6C8A8D097220F8808418649d05A) |
| Aave V3 Pool | [0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951](https://sepolia.etherscan.io/address/0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951) |

Earlier deployments. The app no longer opens rooms on them, but the leaderboard still counts the games settled on the second and third:

| Contract | Address |
| --- | --- |
| First 4-player game (tUSD/ctUSD) | [0x7e2b974e002ce79A19981fff3b26Ee2Ac7131Cc0](https://sepolia.etherscan.io/address/0x7e2b974e002ce79A19981fff3b26Ee2Ac7131Cc0) |
| 4-player game, public USDT stakes | [0x61a8E61BD22c513036f9883244B66d8211E1f03f](https://sepolia.etherscan.io/address/0x61a8E61BD22c513036f9883244B66d8211E1f03f) |
| Party game, public USDT stakes | [0xcbB22BB20237f8Cad2839F3Fc0C3076Db33541DA](https://sepolia.etherscan.io/address/0xcbB22BB20237f8Cad2839F3Fc0C3076Db33541DA) |
| First party game, before vote packing | [0x8F41587343af436FF92113C80529Fe5b062cD4C3](https://sepolia.etherscan.io/address/0x8F41587343af436FF92113C80529Fe5b062cD4C3) |

An earlier USDC version (`AaveYieldVault`, `ConfidentialAaveUSDC`, `ImposterGameAave` in `deployments/sepolia`) is deployed but unused, because Aave refuses USDC deposits.

Our contracts are source-verified on [Sourcify](https://sourcify.dev/server/v2/contract/11155111/0x7e2b974e002ce79A19981fff3b26Ee2Ac7131Cc0) (`node scripts/verify-sourcify.mjs`).

A full 4-player round of the first version was run on Sepolia with the real relayer and KMS proof: [settlement transaction](https://sepolia.etherscan.io/tx/0x5046be12d65fa874472ceaaeb7d9b6e856471b0ccb792797b21e7b4c1cf602b6) (room 2: encrypted cards, encrypted votes, crew win, private ctUSD payouts).

Full test report: [docs/TESTING.md](docs/TESTING.md).

End-to-end game on real Sepolia: `cd frontend && npm run e2e:party -- <players>` (spends test gas from the `PRIVATE_KEY` wallet).

## Code quality

| Check | Command | What it covers |
| --- | --- | --- |
| Contract tests | `npm test` | 55 tests in FHEVM mock mode: confidential stakes and the encrypted paid flag, every phase, ties, eliminations, both win conditions, 4/7/8/10-player deals, card privacy, packed-tally edge cases, tampered KMS proofs, Aave cash shortage, vault solvency over 20 days of games |
| Gas report | `npx hardhat test test/PartyGas.ts` | Per-step gas for a 10-player party game (22.4M in mock mode with confidential stakes; the first version used 40.5M) |
| Solidity lint | `npm run lint:sol` | solhint recommended rules, custom errors only |
| Frontend unit tests | `cd frontend && npm test` | 44 vitest tests; bot clues and votes, rules, word list and error names are checked against the Solidity source so the UI can't drift from the contract |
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
