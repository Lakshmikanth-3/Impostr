# Testing

## Current version: cUSDT stakes (December 13, 2026)

The party game now takes stakes as confidential cUSDT transfers. Contract: [ImposterParty](https://sepolia.etherscan.io/address/0x7EC4C3F4B9D9e8944B496d712027C6979E561e48).

| Room | Players | Result | Transactions |
| --- | --- | --- | --- |
| 1 | 10 (`npm run e2e:party -- 10`, resumed after RPC errors) | Crew won in 3 votes: seat 0 out (crew), then seats 1 and 9 (both imposters); winners 5 + 0.624999 cUSDT each | [settlement](https://sepolia.etherscan.io/tx/0xd0caab9fc00d87a746b0857cfb0036f5b6a2d6946a6a64afcc598089977408cf), 10.2M gas |
| 3 | 4 (1 person, 3 practice bots, in Chrome) | Crew won; totals 0-1-3-0; crew 5 + 0.086666 cUSDT each, imposter 5 | [stake](https://sepolia.etherscan.io/tx/0xbe5f5d1cbd4205357d2c400fe5ffb9d8569c6d7a92da1880c2eaf32b07cf74bb), [vote](https://sepolia.etherscan.io/tx/0xf9704aaca86e6c86aa70f1a6d178af2cddbd49701d453675ee7038697fa35cf4), [settlement](https://sepolia.etherscan.io/tx/0xbab06596389456dd300d18ed3038406dd7e10b3d998f768adeb762f0320ab1a2) |
| 4 | 4 (1 person, 3 practice bots, in Chrome) | Crew won; totals 0-1-0-3; crew 5 + 0.113333 cUSDT each, imposter 5 | [stake](https://sepolia.etherscan.io/tx/0x85e2901478126f8a30db03bb338dce1970e57b3d7de41ef38fa4f45a4a823064), [vote](https://sepolia.etherscan.io/tx/0x702ecb3c75a1248b4ebcd7e64bbf4c014bd1e0272d3fde69a1d934d92bd1c0d6), [settlement](https://sepolia.etherscan.io/tx/0xed0d93a8e29e5490e92872215f43fd0a020b757dbf3599009b84558f383e80b9) |
| 5 | 4 (1 person, 3 practice bots, in Chrome; the demo video) | Crew won, the person was the imposter; totals 1-3-0-0; crew 5 + 0.126666 cUSDT each, imposter 5 | [stake](https://sepolia.etherscan.io/tx/0xf32b0dc887b5ed698f6a701abf16c9bdf1b84673cd9fa6563afc2420901fe6c5), [vote](https://sepolia.etherscan.io/tx/0x75def60b9f987020539d26b56a4c5e23dcdf732a0f08aa1bfabe4b8c614c19f3), [settlement](https://sepolia.etherscan.io/tx/0xbe79cb3df9f17116b3982aa7cc9cb34573f2b790a5a54c48c53c1ba97a985efd) |

The browser games used a throwaway test wallet in place of MetaMask. On the block explorer, the stake and all four payouts appear as cUSDT transfers with hidden amounts.

Contract tests for this change (`test/ImposterParty.ts`, "confidential stakes"): no public token moves during a game, a join without permission fails, a player who cannot pay gets nothing while everyone else is paid in full, the same holds for a cancelled room, yield never exceeds the reserve, and bad stake sizes are refused.

The sections below are the history of earlier versions. They mention public USDT stakes, which the main game no longer uses.

## 1. Contract tests (Hardhat, FHEVM mock)

`npm test`: 55 tests across all the games and vaults. The quick-game tests cover joins, dealing (exactly one imposter, card ACLs, randomness across 50 rooms),
clue turns and timers, encrypted votes (double, late, out-of-range), the tally rule, crew and imposter
payouts, ERC-7984 privacy of payouts, tampered reveal proofs, and cancel/refund.

## 2. Full round on real Sepolia

`cd frontend && npm run e2e` plays a 4-player round against the deployed contracts with Zama's real
testnet relayer and KMS: each player decrypts only their own card, votes are encrypted, the reveal proof
is checked on-chain, and each player decrypts their private ctUSD payout.

Result on 2026-12-09: **PASS**, room 2, crew win (votes 3-1-0-0),
[settlement transaction](https://sepolia.etherscan.io/tx/0x5046be12d65fa874472ceaaeb7d9b6e856471b0ccb792797b21e7b4c1cf602b6).
The run found two bugs, both fixed: a join ran out of gas, and a just-signed decrypt permit was briefly
rejected by the relayer.

## 3. Live website, in a browser (no wallet), 2026-12-09

Run against https://impostr-yield.vercel.app.

| Suite | Checks | Result |
| --- | --- | --- |
| Pages: all 11 routes render, disclaimer on every page, demo banner only on the demo, 404 page | 33 | Pass |
| Navigation, 8 characters, hero image, 16-question FAQ, leaderboard from on-chain events, no leaked secrets, no runtime errors | 15 | Pass |
| Demo round: lobby, card reveal, clue, bots' clues, vote confirm, reveal, simulated label, rewards | 15 | Pass |
| Demo outcomes: crew win (3 votes on the imposter) and imposter win (1-1-1-1 tie) | 2 | Pass |
| Phone width (390 px): no page scrolls sideways | 7 | Pass |

Fixed after this run: the demo labelled the player "You (you)", "Get a wallet" showed a browser alert
instead of opening MetaMask, and the menu showed a scrollbar on phones.

**Not covered by these suites:** wallet pop-ups (connect, approve, sign) on the website. They need a
person with MetaMask and are tested by playing a round in the browser.

## 4. Re-test after fixes, 2026-12-09 (Claude in Chrome)

12 of 14 fixes passed, 1 needed a wallet. One critical bug was found: the clue check rejected every
word containing the letter "s" (a lost regex escape). Fixed, and checked against 9 clue cases
(tasty, wings, octopus, sun, castle tower, abc123, the secret word, "x y", it's). No regressions.

## 5. Playing a real room alone

`cd frontend && npm run bots -- <roomId>` sends the 3 funded test wallets into a real Sepolia room.
They join, give a clue on their turn, cast a random encrypted vote and finish the reveal, so one
person with MetaMask can play a full real game in the browser.

## Aave real-yield round on Sepolia (LINK game)

`cd frontend && npm run e2e -- --aave`, 2026-12-09, room 1 of [ImposterGame (Aave LINK)](https://sepolia.etherscan.io/address/0xFa1bca55b1cBB3C8d07019Eb157990449dDfE43b): **PASS**.

- 4 players staked 5 LINK6 each. The vault lent the 20 LINK to Aave V3, so the interest is real Aave interest, not a reserve.
- Votes 3-1-0-0, crew won. `Settled` reported `yieldPerWinner=112`, which is 0.000112 LINK each for the 3 crew.
- Decrypted cLINK balances: imposter 5.0; crew 5.000112 each.
- Settlement tx: [0xca5b5053…dfb17](https://sepolia.etherscan.io/tx/0xca5b5053f3d7bd62f20e080a26dcf437186786499a50497500a6cd1b2d2dfb17)

Contract tests: 5 for the 18-decimal LINK path (`test/LinkGame.ts`), which check the exact decrypted payouts.

The first try used Aave's USDC. It failed at `joinRoom` with Aave error 51 (supply cap exceeded) and left an empty room 1 in the unused USDC game.

## Main game on Zama's official cUSDT

`cd frontend && npm run e2e -- --cusdt`, 2026-12-09, room 1 of [ImposterGame (cUSDT)](https://sepolia.etherscan.io/address/0x61a8E61BD22c513036f9883244B66d8211E1f03f): **PASS**.

- Stakes: 5 USDTMock each, from Zama's registry. Payouts: encrypted transfers of the official cUSDTMock.
- Votes 0-0-3-1, crew won, `yieldPerWinner=180344` (simulated vault rate).
- Decrypted cUSDT: imposter 5.0, crew 5.180344 each.
- Settlement tx: [0x9cef7c39…08108](https://sepolia.etherscan.io/tx/0x9cef7c398209450fa3d54b85508a06af6bcb242ec4d0b29b73377205b0708108)

## Party game, 10 players on Sepolia

`cd frontend && npm run e2e:party` (resumed with `-- 10 --room 2` after a script timeout), 2026-12-11, room 2 of [ImposterParty](https://sepolia.etherscan.io/address/0x8F41587343af436FF92113C80529Fe5b062cD4C3): **PASS**.

- 10 players joined; 2 imposters dealt (seats 0 and 4); each player decrypted only their own card.
- 2 clue rounds, then vote 1: totals 0-9-1-0-…, seat 1 out, role revealed with proof: **crew**.
- Clue round 3, vote 2: seat 0 out, **imposter**. Clue round 4, vote 3: seat 4 out, **imposter**. Crew wins after 3 vote rounds.
- Payouts as encrypted cUSDT: each of the 8 crew got 5 + 0.776157, both imposters 5.0 (decrypted by each player).
- Settlement tx: [0x2bf73c08…5cc9](https://sepolia.etherscan.io/tx/0x2bf73c085d0340002365d4308188e48e84e2132e90db0ce913a0cbdc5db05cc9)

Contract tests: 17 for `ImposterParty` (`test/ImposterParty.ts`): deals at 4/7/8/10 players, two imposters never on one seat, card privacy, 2 clue rounds before the first vote, an eliminated player skipped and unable to vote, ties, crew and imposter wins with payouts, early start, cancel, and a forged tally rejected.

Bug found on Sepolia: Zama's test USDT, like mainnet USDT, refuses to change one non-zero allowance to another. The app and scripts now reset a leftover allowance to 0 first.

## Gas-optimized party game (packed tally), 5 players

Contract `ImposterParty` 0xcbB22BB20237f8Cad2839F3Fc0C3076Db33541DA. Run with `npm run e2e:party -- 5`: two clue rounds, five encrypted votes (about 527K gas each), the tally decrypted as one packed handle and checked against the KMS proof, then the role reveal and payouts. The crew won and each player decrypted their own cUSDT balance. [Settlement tx](https://sepolia.etherscan.io/tx/0xfb65324f952d60c67854ecb3f499121d0f9c0c3ef11be129e45538662b485815).

## Yield vault solvency, 2026-12-12

Found by reading the live vault between games: `MockYieldVault` kept a rounding remainder after its last share was redeemed, and that remainder kept compounding at the demo rate. In a simulation of one game a day, share rounding started taking part of players' stakes on day 7. No real game had lost a stake when this was found.

The fix: an empty vault returns the remainder to its reserve, shares have six extra decimals, and deposits stop accruing 20 minutes after the latest deposit, which slows how fast an unfinished room uses up the reserve. If the reserve ever runs out, games pay no yield until it is refilled, but stakes are safe. Anyone can also move an unfinished room to its end once its timers pass. `test/MockYieldVault.ts` has four tests, including an abandoned 100-token room followed by 70 games; the first three were run against the old contract and failed. The vault address is immutable in the games, so the fix reaches Sepolia only with a redeploy of the vault and both USDT games. The Aave game uses a different vault.

## Solo games with practice bots (December 13, 2026)

Played in a real Chrome browser against Sepolia, with a throwaway test wallet in place of MetaMask, through the "Play now with bots" button.

| Party room | Players | Result | Time from button to payout | Notes |
| --- | --- | --- | --- | --- |
| 6 | 4 | Crew won | about 7 min | First version |
| 7 | 4 | Imposter won | about 5 min | Page reloaded mid-game; bots resumed |
| 10 | 4 | Crew won | about 4 min | Bots already funded, encryption warmed up |
| 11 | 6 | Imposter won | about 7 min | Two votes, two eliminations, page reloaded mid-game, no errors |

The bots ran every proof step, so the player only signed their own moves.
