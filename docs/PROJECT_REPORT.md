# Impostr Yield: Project Report

> **Disclaimer:** This project is not audited, endorsed or operated by Zama. Use at your own risk.

**Find the imposter. Risk nothing. Win the yield.**

Impostr Yield is a social deduction game for 4 to 10 players on Ethereum Sepolia. It uses the Zama Protocol (FHEVM) to keep its secrets encrypted onchain. One or two players are secretly imposters. Everyone else gets a secret word. Players give one-word clues and vote out the liar. Every player stakes the same amount of **cUSDT**, Zama's official testnet confidential USDT. Everyone gets their stake back, and the winning side splits the yield.

| | |
| --- | --- |
| Event | Zama Developer Program Mainnet Season 5 (Confidential Gaming) |
| Live app | https://impostr-yield.vercel.app |
| Repository | https://github.com/Lakshmikanth-3/Impostr |
| Network | Sepolia testnet |
| Main contract | [`ImposterParty`](https://sepolia.etherscan.io/address/0x7EC4C3F4B9D9e8944B496d712027C6979E561e48) |

## 1. The problem

In an online imposter game, a server knows who the imposter is. On a public blockchain it is worse: the imposter, the secret word and every vote would sit in contract storage for anyone to read.

| Data | If it were public | With FHE |
| --- | --- | --- |
| Imposters | Everyone knows who to vote for | Nobody knows until a role is proven |
| Secret word | The imposter reads it and blends in | Only crew members can decrypt it |
| Votes | Players copy the leading vote | Counted while encrypted; only totals are opened |
| Stakes and payouts | Everyone watches your money | Encrypted ERC-7984 transfers; only you can read your balance |

**The pitch:** nobody knows who the imposter is: not the players, not the contract, not us.

## 2. How a game works

1. **Create a room** for 4-10 players with a stake, use "Find me a game", or press "Play now with bots".
2. **Join.** The contract takes the stake with an encrypted cUSDT transfer. New players get free test cUSDT in one transaction.
3. **Deal.** When the room fills (or the host starts early with 4 or more), the contract draws the imposters and the word with encrypted randomness and builds one encrypted card per player.
4. **Open your card.** You decrypt only your own: the word, or "you are the imposter".
5. **Clues.** Two rounds of one public word each, in seat order.
6. **Vote.** Everyone still in casts an encrypted vote. Only the totals are opened, with a KMS proof.
7. **Someone is out.** The most-voted player leaves and only their role is revealed. A tie removes nobody. If an imposter remains, there is one more clue round and another vote.
8. **End.** The crew wins when every imposter is out. The imposters win if one survives every vote round. Payouts go out as encrypted cUSDT.

| Players | Imposters | Most vote rounds |
| --- | --- | --- |
| 4 | 1 | 1 |
| 5-6 | 1 | 2 |
| 7 | 1 | 3 |
| 8 | 2 | 3 |
| 9-10 | 2 | 4 |

Every stage has a timer (30 minutes to fill a room, 10 per clue turn, 5 to vote), after which any address can move the game on. A room that never fills can be cancelled, and every paid stake is returned.

## 3. Confidentiality design

**Dealing without knowing the imposter.** The contract cannot branch on an encrypted value, so it builds every card with an encrypted select and gives each card to exactly one address with `FHE.allow`. Two imposters never share a seat: the second is offset from the first by 1 to n-1.

**Packed encrypted votes.** A vote adds `1 << (4 * seat)` to one encrypted `uint64`. One handle holds all ten totals, which halved the gas of a 10-player game. A vote for a seat that does not exist adds zero.

**Proven results.** Totals and roles are made publicly decryptable, and the contract accepts them only with a valid KMS signature (`FHE.checkSignatures`). A forged result reverts.

**Confidential stakes.** Joining calls `confidentialTransferFrom` on cUSDT. An ERC-7984 transfer moves zero instead of reverting when the balance is short, so the contract compares the encrypted amount received with the stake and keeps the answer as an encrypted flag. Every payout is `FHE.select(paid, amount, 0)`. An unfunded seat gets nothing and cannot take other players' money.

### What is public by design

- Who joined, the clue words, and who has voted (not for whom).
- The room's stake size, because players must agree on it. One game's split can therefore be worked out from its public result. Running balances stay private.
- Vote totals. If everyone votes the same way, the totals show it.

## 4. Contracts

| Contract | Purpose |
| --- | --- |
| `ImposterParty.sol` | The main game: rooms, cUSDT stakes, encrypted deal and votes, proof-checked results, confidential payouts |
| `ConfidentialFaucet.sol` | 1,000 test cUSDT in one transaction |
| `ImposterGame.sol` | Quick 4-player game, now used with Aave |
| `AaveLinkVault.sol`, `Link6.sol`, `ConfidentialLink6.sol` | Lend LINK stakes to Aave V3 and pay out in confidential cLINK |

**Yield.** The main game's yield is simulated: 0.5% of the stakes per minute for up to 20 minutes, paid from a reserve in the contract and labelled as simulated in the app. If the reserve runs out, games pay no yield but stakes are still returned. The quick game earns real Aave V3 Sepolia interest, which is small over a few minutes. It uses LINK because Aave's Sepolia stablecoins are over their supply caps.

## 5. Testing

| Suite | Result |
| --- | --- |
| Contract tests, FHEVM mock mode (`npm test`) | 55 passing |
| Frontend unit tests (`cd frontend && npm test`) | 44 passing |
| solhint, oxlint, TypeScript build | Clean |
| Full games on Sepolia with the real relayer and KMS | See [TESTING.md](TESTING.md) for transactions |

The tests cover deals at every table-size step, card privacy, ties, eliminations, both win conditions, tampered proofs, vote-packing edge cases, players who cannot pay, cancelled rooms, the yield cap, and Aave cash shortages. CI runs every offline check on each push.

## 6. Frontend

React, TypeScript and Vite, with ethers and `@zama-fhe/sdk`. Votes are encrypted in the browser, and cards and balances are decrypted only in their owner's browser.

- **Play with bots.** One person can play a full real game on Sepolia. Bots use throwaway wallets kept in the browser. They see only their own cards.
- **Wallet.** Free test cUSDT and a private balance that opens with a signature.
- **Leaderboard.** Built from `Settled` events on Sepolia, including earlier deployments.
- **Demo.** Works without a wallet and is labelled as simulated on every screen.

## 7. Limits

- Testnet only, and not audited.
- The main game's yield is simulated.
- Players who talk outside the game can collude, as in any party game.
- Bot rooms are practice: your browser holds the bots' keys.
- The game depends on Zama's relayer and KMS being online. If they are slow, a stage can be retried.

## 8. Running it

```bash
npm install
npm test                           # 55 tests in FHEVM mock mode

npx hardhat vars set PRIVATE_KEY   # testnet-only wallet with Sepolia ETH
npm run deploy:party               # main game; writes frontend/src/lib/party.deployment.json
npm run deploy:aave                # quick game on Aave V3

cd frontend && npm install && npm run dev
npm run e2e:party -- 4             # a full game on Sepolia from the command line
```
