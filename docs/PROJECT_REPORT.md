# Imposter Yield: Project Report

> **Disclaimer:** This project is not audited, endorsed or operated by Zama. Use at your own risk.

**Find the imposter. Risk nothing. Win the yield.**

Imposter Yield is a 4-player social deduction game that runs on Ethereum Sepolia, using the Zama Protocol (FHEVM) to keep its secrets encrypted onchain. One player is secretly the imposter. Everyone else gets a secret word. Players give one-word clues, then vote on who is lying. Every player stakes the same amount, the stakes earn yield in a vault during the round, everyone gets their stake back, and the winning side splits the yield.

| | |
| --- | --- |
| Event | Zama Developer Program Mainnet Season 5 (Confidential Gaming) |
| Deadline | December 14, 2026, 23:59 AOE |
| Repository | https://github.com/Lakshmikanth-3/Impostr |
| Network | Sepolia testnet |
| Status (Dec 8) | Contracts and tests done; UI designed; Sepolia deploy and frontend build next |

---

## 1. The problem

In every online imposter game, a server knows who the imposter is. On a public blockchain it is worse: the imposter's seat, the secret word and every vote would sit in contract storage where anyone can read them. The game is over before it starts.

| Data | If it were public | With FHE |
| --- | --- | --- |
| Imposter identity | Everyone knows who to vote for | Unknown to everyone until the reveal |
| Secret word | The imposter reads it and blends in | Only crew members can decrypt it |
| Votes | Players copy the leading vote | Counted while encrypted; only totals are opened |
| Winnings | Everyone sees what you won | Confidential ERC-7984 balance only you can read |

**The pitch:** in Imposter Yield, nobody knows who the imposter is: not the players, not the contract, not us.

---

## 2. How a round works

1. **Create a room.** A host sets the stake (default 10 tUSD) and opens a room.
2. **Join and stake.** Four players join. Each stake goes straight into a yield vault.
3. **Deal.** When the 4th player joins, the contract draws the imposter seat and the word with encrypted onchain randomness and builds 4 encrypted cards.
4. **Open your card.** Each player decrypts only their own card: crew see the word, the imposter sees "YOU ARE THE IMPOSTER".
5. **Clues.** In seat order, each player submits one public clue word (max 24 characters).
6. **Vote.** Each player casts an encrypted vote for a seat. Votes are tallied while encrypted.
7. **Reveal.** The imposter seat, the word and the 4 vote totals are publicly decrypted with a KMS proof that the contract verifies.
8. **Settle.** Everyone gets their stake back as confidential ctUSD. If a single seat got the most votes and it was the imposter, the 3 crew members split the yield. Otherwise (wrong accusation, tie, or no votes) the imposter takes all of it.

### Timeouts

| Situation | Rule |
| --- | --- |
| Room not full in 30 minutes | Anyone can cancel; everyone is refunded their share of the vault |
| A player skips their clue | After the 10-minute clue deadline anyone can skip the remaining clues |
| A player does not vote | Counted as no vote after the 5-minute vote deadline |
| Nobody calls reveal | Any address can call it once all votes are in or the deadline passes |

Every transition is either a player action or a public deadline, so no room can get stuck.

---

## 3. Architecture

```
            ┌──────────────┐  approve + joinRoom   ┌──────────────────┐
 Player ───▶│   TestUSD    │──────────────────────▶│   ImposterGame   │
 wallet     │ (ERC-20)     │                       │  rooms, FHE deal │
            └──────────────┘                       │  votes, reveal   │
                   ▲                               └────────┬─────────┘
                   │ redeem at settle      deposit on join  │
            ┌──────┴───────────┐◀─────────────────────────────┤
            │ MockYieldVault   │                              │ wrap pot once,
            │ (ERC-4626)       │                              │ encrypted transfers
            └──────────────────┘                    ┌─────────▼──────────┐
                                                    │ ConfidentialTestUSD│──▶ Player's private
                                                    │ (ERC-7984 wrapper) │    ctUSD balance
                                                    └────────────────────┘
        Zama coprocessor: FHE ops + randomness · KMS: decryption proofs
```

| Contract | Purpose | Built on |
| --- | --- | --- |
| `ImposterGame.sol` | Rooms, phases, FHE dealing, encrypted voting, verified reveal, settlement | `@fhevm/solidity` 0.11 (`FHE`, `euint8`, `euint64`, `externalEuint8`), `ZamaEthereumConfig`, OpenZeppelin `ReentrancyGuard`, `SafeERC20` |
| `MockYieldVault.sol` | ERC-4626 vault whose assets grow linearly at an accelerated testnet rate (0.5% of deposits per minute), paid from a pre-funded reserve | OpenZeppelin `ERC4626` |
| `TestUSD.sol` | 6-decimal test token with a public `faucet()` (1,000 tUSD per call) | OpenZeppelin `ERC20` |
| `ConfidentialTestUSD.sol` | ERC-7984 confidential wrapper of TestUSD; all payouts are made in it | OpenZeppelin Confidential Contracts 0.5 (`ERC7984ERC20Wrapper`) |

### Main functions (`ImposterGame`)

| Function | Phase | What it does |
| --- | --- | --- |
| `createRoom(stake)` | → Lobby | Opens a room; the caller does not auto-join |
| `joinRoom(roomId)` | Lobby | Pulls the stake, deposits it into the vault, assigns the next seat; the 4th join deals |
| `getMyCard(roomId)` | Clues onward | Returns the caller's encrypted card handle for user decryption |
| `submitClue(roomId, clue)` | Clues | Stores the caller's public clue, in seat order |
| `skipClue(roomId)` | Clues, after deadline | Records missing clues as empty and opens voting |
| `vote(roomId, encVote, proof)` | Voting | Adds an encrypted vote to the encrypted tally |
| `requestReveal(roomId)` | Voting → Revealing | Marks the 6 result handles as publicly decryptable |
| `revealHandles(roomId)` | view | The 6 handles to send to the relayer, in the order `finalizeReveal` expects |
| `finalizeReveal(roomId, cleartexts, proof)` | Revealing → Settled | Verifies the KMS proof, picks the winner, settles funds |
| `cancelRoom(roomId)` | Lobby, after deadline | Refunds every joined player |
| `getRoom(roomId)` / `seatOf(roomId, player)` | view | Public room data for the UI (no ciphertext handles) |

Events: `RoomCreated`, `PlayerJoined`, `Dealt`, `ClueSubmitted`, `Voted`, `RevealRequested`, `Settled`, `Cancelled`.

---

## 4. Confidentiality design

### What is encrypted

| Value | FHE type | Who can decrypt | Becomes public |
| --- | --- | --- | --- |
| Imposter seat | `euint8` | Contract only (for computation) | At reveal |
| Word index | `euint8` | Contract only | At reveal |
| Each card | `euint8` | Only that seat's player | Implied at reveal |
| Vote totals | `euint8` | Contract only | At reveal (totals only) |
| Individual votes | encrypted input, never stored | Nobody | Never |
| Winnings | ERC-7984 `euint64` balance | Only the holder | Never |

### Randomness

`FHE.randEuint8(4)` picks the imposter seat and `FHE.randEuint8(32)` picks the word, inside the transaction of the 4th join. The upper bound must be a power of 2, which is why the game uses 4 seats and 32 words. No player, host or deployer can predict or choose the result, and the draw happens only after all seats are taken.

### Dealing without knowing the imposter

The contract cannot branch on an encrypted value, so it builds every card with an encrypted select and gives each card to exactly one address:

```solidity
ebool isImp = FHE.eq(r.imposterSeat, i);
euint8 card = FHE.select(isImp, impCard, r.wordIndex); // IMPOSTER_CARD = 255
FHE.allowThis(card);
FHE.allow(card, r.players[i]);
```

### Encrypted voting

Each vote arrives as an encrypted input with a proof. The contract adds `eq(vote, seat)` to each seat's counter, so it never learns the choice. Every vote runs the same 4-step loop, so gas reveals nothing. Out-of-range values (4 to 255) match no seat and count as blank.

### Verified reveal

1. `requestReveal` calls `FHE.makePubliclyDecryptable` on the imposter seat, word and 4 vote totals.
2. Anyone fetches the cleartexts and the KMS decryption proof from the Zama relayer (`publicDecrypt`).
3. `finalizeReveal` calls `FHE.checkSignatures(handles, cleartexts, proof)` before using any value, so a forged result reverts.

### Confidential payouts (ERC-7984)

At settlement the game redeems the vault, wraps the whole pot into ctUSD in a single call, then pays each player with an encrypted `confidentialTransfer`. The public ERC-20 transfer only ever shows the pot total, never an individual payout.

**Honest limit:** once the result is public, one round's split can be worked out from the public stake and result. What stays private is each player's running ctUSD balance across rounds and what they do with it afterwards.

### What is public by design

Who joined and their seat, the clue words, and who has voted (not for whom).

### Known leakage

| Leak | Risk | Mitigation |
| --- | --- | --- |
| A player shares a screenshot of their card | Collusion | Out of scope, as in any party game |
| Timing of card decryption | None | All 4 cards exist, so decrypting reveals nothing |
| Gas used by `vote` | None | Fixed 4-step loop for every vote |
| Payout amounts of one round | Low | Derivable from the public result; balances stay private |

---

## 5. Yield and settlement

- Stakes are deposited into `MockYieldVault`, and each room tracks its own vault shares, so rooms never mix funds.
- Demo rate: 0.5% of deposits per minute. A 40 tUSD pot over a 5-minute round earns about 1 tUSD. This is an accelerated testnet rate, not a real return.
- At settlement each player gets exactly their stake back. If the crew wins, the 3 crew members split the yield equally. If the imposter wins, they take all of it (3 times a crew share, for the harder role).
- Rounding dust (at most 2 units) goes to a treasury address.
- If the vault ever returns less than the principal, everyone gets an equal share and no yield is paid.
- Settlement follows checks-effects-interactions: the phase is set before any transfer, and settle, join and cancel are `nonReentrant`.

| Outcome | Each crew member | Imposter |
| --- | --- | --- |
| Crew catches the imposter | 10.00 + 0.33 ctUSD | 10.00 ctUSD |
| Imposter survives | 10.00 ctUSD | 10.00 + 1.00 ctUSD |

---

## 6. Testing

The suite runs in the FHEVM Hardhat plugin's mock mode: `npm test`. **19 tests, all passing.**

| Area | What is tested |
| --- | --- |
| Join | Stake pulled and deposited, seats assigned, double join and 5th join rejected, zero stake rejected |
| Deal | Exactly one of 4 decrypted cards is the imposter card; the other 3 share one word in range |
| Access control | A player cannot decrypt another player's card; outsiders cannot read any card |
| Randomness | Across up to 50 rooms, every seat is the imposter at least once |
| Clues | Turn order, 24-byte limit, non-players rejected, skip only after the deadline |
| Votes | Double votes, non-players and late votes rejected; out-of-range votes count as blank; early reveal refused |
| Tally | Crew win, imposter win, tie and zero votes give the right winner |
| Reveal | Tampered cleartexts and a bad proof revert; a second settle reverts |
| Settlement | Exact principals and yield split, dust to treasury, game and vault left empty |
| ERC-7984 | Payouts land as ctUSD that only the owner can decrypt |
| Cancel | Only in Lobby after the deadline; refunds every joined player; dealt rooms cannot be cancelled |

**Bug found by the tests:** with zero votes, all 4 vote counters were the same encrypted-zero handle, which broke the reveal proof. Each counter now starts as its own distinct encrypted zero.

---

## 7. User interface

A design canvas with the full UI is published privately: one landing page and 6 in-game pages, all clickable and linked together.

**Visual style:** comic-book panels with thick navy borders and hard offset shadows; pastel blocks (sky, mint, butter, pink, lilac, peach); condensed display type (Anton) and body (Barlow Condensed); tilted black title plates; navy pill buttons.

**Landing page:** a floating RULES · logo · PLAY nav; an "IMPOSTER YIELD!" hero with fanned player cards around a sealed card; a scrolling letter-tile marquee; "The game" with a 3D table render that tilts with the mouse; a stats row; "Meet the table" with shuffle; "What stays secret"; a plain-words privacy glossary; no-loss stake payouts; "Provably fair" verify panel; a "Pull up a chair" footer; and the disclaimer.

| In-game page | What the player does | Encryption wait shown as |
| --- | --- | --- |
| 1 · Lobby | Watch seats fill, see the pot earning, copy the invite link | Stake chip dropping in |
| 2 · Your card | Tap to open the sealed card, which flips in 3D | "Shuffling cards…" riffle |
| 3 · Clues | Type and drop a one-word clue; see others appear | None |
| 4 · Vote | Pick a player and seal the vote | "Sealing your vote…" then a SEALED stamp |
| 5 · Reveal | Watch votes count up, the imposter's card flip red, payouts and proof | "Counting votes…" |
| 6 · Wallet | Reveal the private ctUSD balance, use the faucet, withdraw to tUSD | "Opening…" |

UX rules: no ciphertext handles or the word "decrypt" in the main flow; every wait is a themed moment; one primary action per screen; works at phone width; respects reduced-motion settings; the disclaimer is shown on every page.

---

## 8. Status

| Item | Status |
| --- | --- |
| Contracts (`ImposterGame`, vault, tokens) | Done |
| ERC-7984 confidential payouts | Done |
| Test suite (19 tests) | Passing |
| Deploy script | Done; runs on a local Hardhat chain |
| Sepolia deployment and verification | **To do:** needs `MNEMONIC`, `INFURA_API_KEY`, `ETHERSCAN_API_KEY` and Sepolia ETH |
| UI design (landing + 6 pages) | Done, on the design canvas |
| React frontend wired to the contracts | **To do** |
| Live website (Vercel) | **To do** |
| README | Done; needs Sepolia addresses and live link once deployed |
| 3-minute video, recorded with a real voice | **To do (team)** |
| X thread | **To do (team)** |
| Submission form | **To do (team)**, once everything is final |

---

## 9. Remaining plan

| Date | Deliverable | Done when |
| --- | --- | --- |
| Dec 9 | Deploy and verify all 4 contracts on Sepolia; play one round with Hardhat tasks | `Settled` event on Sepolia Etherscan |
| Dec 10–11 | React + Vite frontend from the design: wallet, lobby, card decryption, clues | 4 wallets see their own cards in the browser |
| Dec 12 | Vote, reveal, wallet pages; deploy to Vercel | Full round played in 4 browser windows |
| Dec 13 | Polish, README with addresses, CI, backup recording | A friend plays without help |
| Dec 14 | Record video, post X thread, submit | Submission confirmed before the deadline |

**Cut order if behind:** animations polish first, then the glossary and extra landing sections. **Never cut:** Sepolia deploy, encrypted cards, encrypted votes, verified reveal, ERC-7984 payouts, README, video.

---

## 10. Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Relayer or Sepolia slow on demo day | Video stalls | Record a full round early as a backup clip |
| Relayer SDK package changes (`@zama-fhe/relayer-sdk` is deprecated in favour of `@zama-fhe/sdk`) | Frontend decryption breaks | Use the package the current Zama docs use; test user and public decryption first |
| Testing with 4 wallets is slow | Bugs found late | Hardhat task scripts that play all 4 seats automatically |
| Gas limits on deal or vote | Transactions revert | Loops fixed at 4, `euint8` everywhere; measure gas on Sepolia |
| ctUSD withdraw needs an async decryption step | Confusing UX | Two-step withdraw with clear progress in the Wallet page |

---

## 11. Submission checklist

- [x] Public GitHub repo with contracts, tests and MIT license
- [x] Project name without "Zama"
- [x] Disclaimer in the README
- [x] ERC-7984 confidential token used for payouts
- [ ] Frontend code in the repo, with the disclaimer shown in the app
- [ ] Verified Sepolia addresses for all 4 contracts in the README
- [ ] Live website
- [ ] 3-minute video recorded by a real person, real voice
- [ ] X thread with the video, live link and repo
- [ ] Submission form, sent once only, from the email used for the Zama API key

---

## 12. Running it

```bash
npm install
npm run compile
npm test                       # 19 tests in FHEVM mock mode

npx hardhat vars set MNEMONIC
npx hardhat vars set INFURA_API_KEY
npx hardhat vars set ETHERSCAN_API_KEY
npm run deploy:sepolia
```
