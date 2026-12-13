# Architecture

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

This page explains how the code is laid out. For the game rules, see the [README](../README.md). For the full design write-up, see [PROJECT_REPORT.md](PROJECT_REPORT.md).

## Layout

```
contracts/
  ImposterParty.sol        4-10 player game: encrypted deal, clue rounds, encrypted votes, packed tally, settlement
  ImposterGame.sol         Quick 4-player game (one vote)
  ConfidentialFaucet.sol   1,000 free test cUSDT in one transaction
  MockYieldVault.sol       ERC-4626 vault with testnet yield, used by earlier games
  AaveLinkVault.sol        ERC-4626 vault that supplies LINK to Aave V3 (real yield)
  Link6.sol, Confidential*.sol   6-decimal wrapper and ERC-7984 confidential tokens
  test/MockAavePool.sol    Test-only Aave pool (accrue, cash shortage)
deploy/                    hardhat-deploy scripts, one tag per game
test/                      Hardhat tests in FHEVM mock mode, plus a gas report
scripts/                   ABI export to the frontend, Sourcify verification
frontend/
  src/lib/                 Logic with no React: contract calls, config, rules, formatting
  src/lib/__tests__/       vitest unit tests
  src/components/          Shared React components (wallet provider, avatar, status boxes)
  src/pages/               One file per screen
  scripts/                 Sepolia end-to-end runs and bots that fill a room
```

## One party game, end to end

| Step | Contract function | What is encrypted |
| --- | --- | --- |
| Create a room | `createRoom(stake, maxPlayers)` | Nothing yet (the host takes a seat with `joinRoom` like everyone else) |
| Join | `joinRoom` | The stake transfer (cUSDT) and a per-seat "paid" flag |
| Start: the deal | `startGame` | Imposter seats (`euint8`), word index (`euint8`), each card (`euint8`, readable only by its player) |
| Clue rounds | `submitClue` / `skipClue` | Clues are public words, on purpose |
| Vote | `vote(encVote, proof)` | Each vote; all totals in one `euint64` |
| Count | `requestTally` → `finalizeTally` | Only the totals are made public, checked against the KMS signature |
| Show the voted-out role | `finalizeRole` | That one role is made public |
| End and pay out | `finalizeGame` | Payouts are sent as ERC-7984 confidential transfers |

## Design decisions

**Votes are packed.** Each vote adds `1 << (4 * seat)` to one encrypted `uint64`, so ten seats fit in 40 bits. A seat can get at most 10 votes, which fits in 4 bits. One handle is decrypted per round instead of ten. This cut a 10-player game from 40.5M to 19.7M gas in mock mode; confidential stakes brought it to 22.4M (`test/PartyGas.ts`). On Sepolia the real cUSDT token costs more: the 10-player payout used 10.2M gas. A vote for a seat that does not exist adds zero, so a bad ciphertext cannot shift another seat's count. A test covers this.

**Decryption is public but proven.** Any player can push a stage forward. Results are made publicly decryptable, and the `finalize*` functions accept them only with a valid KMS signature (`FHE.checkSignatures`). A test sends tampered totals and expects a revert.

**Two imposters never share a seat.** The second seat is `(first + 1 + rand(n-1)) mod n`, so the two seats always differ. A test checks this over 10 deals.

**The UI cannot drift from the contract.** The frontend unit tests read `ImposterParty.sol` and check that the player range, word count and clue-round limit match the frontend's rules helpers.

**Stakes are confidential too.** `joinRoom` pulls cUSDT with `confidentialTransferFrom`; the player first makes the game an operator with `setOperator`. An ERC-7984 transfer moves zero when the balance is short, instead of reverting. The contract compares the encrypted amount it received with the stake and keeps the answer as an encrypted flag. Every payout goes through `FHE.select(paid, amount, 0)`, so an unfunded seat can never take other players' money, and the chain does not reveal who was short.

**Stakes are never at risk from the game.** Every paid seat gets its stake back. Only the yield is split. It comes from a reserve held by the contract, and the room's yield is capped by what is in that reserve.

**The site and the contract move together.** `npm run deploy:party` writes the new addresses to `frontend/src/lib/party.deployment.json`, which is committed.

## Frontend modules

| Module | Role |
| --- | --- |
| `lib/config.ts`, `lib/party.deployment.json` | Party game addresses (committed), other settings from `VITE_*` env |
| `lib/stats.ts` | Leaderboard totals across the current and earlier deployments, unit tested |
| `lib/wallet.ts` + `components/WalletProvider.tsx` | Read-only RPC provider; wallet context and its provider |
| `lib/game.ts` | Quick game calls, transaction helpers, `friendlyError` |
| `lib/party.ts` | Party game calls, log paging, quick match |
| `lib/botBrain.ts`, `lib/bots.ts` | Practice bots: pure clue and vote choices (unit tested), and the loop that plays them on Sepolia |
| `lib/zama.ts` | Zama SDK setup, user and public decryption, with retries |
| `lib/hooks.ts` | `useNow`, `useAction`, `useProfiles` |
| `lib/clues.ts`, `lib/words.ts`, `lib/format.ts` | Pure helpers, unit tested |

## Checks

`npm test` and `npm run lint:sol` at the root, then `npm run lint`, `npm test` and `npm run build` in `frontend/`. CI runs them all on every push. The Sepolia scripts (`npm run e2e:party`) need funded testnet wallets, so they run by hand. Their results are in [TESTING.md](TESTING.md).
