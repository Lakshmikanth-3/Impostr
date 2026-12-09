# PRD: Imposter Yield (Zama Season 5)

> **Planning document, written before the build (Dec 8).** What shipped goes further in three places; see [PROJECT_REPORT.md](PROJECT_REPORT.md) and the [README](../README.md):
> - **Payouts use Zama's official testnet cUSDT** from the Sepolia token registry, not our own ctUSD.
> - **Real Aave V3 yield** is available as a second game (stakes in Aave's test LINK), next to the simulated-yield game.
> - **Matchmaking:** "Find me a game" seats you in the fullest open room, or opens one.
>
> The frontend uses ethers and `@zama-fhe/sdk` rather than viem; live updates use polling.

Dec 7, 2026 · @Lakshmikanth

## Overview

Imposter Yield is a 4-player onchain social deduction game on the Zama Protocol: one secretly chosen imposter, encrypted words, encrypted votes, and a no-loss stake where the winning side takes all the yield. Target: a top-3 finish in Zama Developer Program Mainnet Season 5 (Confidential Gaming), deadline December 14, 2026, 23:59 AOE.

**Tagline:** Find the imposter. Risk nothing. Win the yield.

### Problem

Online imposter games run on a server that knows who the imposter is. A public blockchain is worse: the imposter's address, every player's word and every vote would sit in contract storage for anyone to read. The game cannot exist onchain without encryption.

### Solution

- The contract picks the imposter and the secret word with FHE randomness. Nobody, including the contract deployer, knows the result.
- Each player gets their own encrypted card. Only that player can decrypt it.
- Votes are encrypted and tallied while encrypted. Only the final count is revealed.
- Stakes go into a yield vault. Everyone gets their principal back; the winning side splits the yield.
- After the round, the word, the imposter and the tally are publicly decrypted, so anyone can verify the round was fair.

### Why FHE is required

| Data | If public | With FHE |
| --- | --- | --- |
| Imposter identity | Game over at the start | Unknown to everyone until reveal |
| Secret word | Imposter reads it and blends in | Only crew members can decrypt it |
| Votes | Bandwagoning and copying the leader | Hidden until the tally is revealed |

### Goals

1. A full round (join, card reveal, clues, vote, settle) works end to end on Sepolia with 4 wallets.
2. Every hidden value is an FHE type with correct ACL; nothing secret is ever stored in plaintext.
3. The UI hides FHE latency behind game animations.
4. Contract test coverage of every phase and every edge case listed in this PRD.
5. A 3-minute live demo recorded by a real person.

### Non-goals for the hackathon

- Multiple rounds, multiple imposters, special roles.
- ~~Real Aave or Morpho yield~~ (shipped anyway: an Aave V3 game, next to the simulated-yield vault).
- Onchain chat. Clues are typed into the contract as short public strings; discussion happens off-chain.
- Accounts or mainnet deployment. (Simple matchmaking shipped anyway.)

## Game rules and player flow

One round, 4 players, one imposter, about 5 minutes of play. The crew wins by voting out the imposter; the imposter wins by surviving the vote.

### Rules

- **Players:** exactly 4 (constant `MAX_PLAYERS = 4`, easy to raise to 6 later).
- **Stake:** each player deposits the same fixed amount set by the room creator (default 10 test USDC).
- **Word list:** 32 public words, stored in the contract and the frontend. The secret word is an encrypted index into this list.
- **Cards:** crew members see the word. The imposter sees "YOU ARE THE IMPOSTER".
- **Clues:** each player, in join order, submits one public clue word (max 24 characters). The imposter bluffs.
- **Vote:** each player casts one encrypted vote for a seat number (0 to 3). Self-votes are allowed but wasted.
- **Result:** the seat with the most votes is accused. If the accused seat is the imposter, the crew wins. If not, or if the top count is tied, the imposter wins.
- **Payout:** every player gets their principal back. The winning side splits the accrued yield equally (imposter alone, or the 3 crew members).

### Player flow

1. **Create room:** the host sets the stake and opens a room. The room gets an id and a share link.
2. **Join and stake:** each player approves the token and calls `joinRoom`. The stake moves into the vault.
3. **Deal:** when the 4th player joins, the contract draws the imposter seat and the word index with FHE randomness and builds 4 encrypted cards.
4. **Reveal card:** each player signs a user-decryption request and privately sees their own card.
5. **Clue phase:** players submit clues in seat order, with a 60-second soft timer per player in the UI and a 10-minute onchain deadline.
6. **Vote phase:** players submit encrypted votes, with a 5-minute onchain deadline.
7. **Reveal:** anyone calls `requestReveal`. The tally, the imposter seat and the word are made publicly decryptable and verified onchain.
8. **Settle:** the contract withdraws from the vault, returns each principal and pays the yield to the winners. The UI shows the reveal screen: who was the imposter, the word, the vote counts and each payout.

### Timeouts

| Situation | Rule |
| --- | --- |
| Room not full in 30 minutes | Anyone can cancel; all principals and any yield are refunded pro rata |
| A player skips their clue | Clue recorded as empty after the clue deadline; game continues |
| A player does not vote | Counted as no vote after the vote deadline |
| Nobody calls reveal | Any address can call it after the vote deadline |

### Stretch mode: Undercover

The word list becomes 16 word pairs. Crew members get word A and the imposter gets the similar word B (for example Pizza and Burger), so the imposter does not know they are the imposter. Implementation changes one line: the imposter's card becomes the pair's decoy index instead of the sentinel.

## Confidentiality design

The contract never learns who the imposter is: every secret is an FHE ciphertext, each card is readable only by its own player, and only aggregate results are ever decrypted.

### Encrypted state

| Value | FHE type | Who can decrypt | When it becomes public |
| --- | --- | --- | --- |
| `imposterSeat` | `euint8` | Contract only (for computation) | At reveal |
| `wordIndex` | `euint8` | Contract only | At reveal |
| `cards[seat]` | `euint8` | That seat's player | At reveal (implied by word and imposter) |
| `voteCount[seat]` | `euint8` | Contract only | At reveal (totals only) |
| Individual votes | `euint8` input, never stored | Nobody | Never |
| Stake amounts | Public `uint256` | Everyone | Always (fixed per room) |

### Randomness

- `imposterSeat = FHE.randEuint8(4)` and `wordIndex = FHE.randEuint8(32)`. The upper bound must be a power of 2, which is why the game uses 4 seats and 32 words.
- Randomness is generated by the Zama coprocessor inside the deal transaction. No player, host or deployer can predict or choose it.
- The deal runs only after the 4th player joins, so nobody can see the seat count change and pick a seat after the draw.

### Dealing cards without knowing the imposter

The contract cannot write `if (seat != imposter)`, because `imposterSeat` is encrypted. Instead it builds a card for every seat with an encrypted select and grants each card to one address:

```solidity
for (uint8 i = 0; i < 4; i++) {
    ebool isImp = FHE.eq(r.imposterSeat, FHE.asEuint8(i));
    euint8 card = FHE.select(isImp, FHE.asEuint8(IMPOSTER_CARD), r.wordIndex); // IMPOSTER_CARD = 255
    FHE.allowThis(card);
    FHE.allow(card, r.players[i]);
    r.cards[i] = card;
}
```

### Encrypted voting

A vote arrives as an encrypted input with a proof. The contract adds 1 to the matching seat's counter without learning which seat it was:

```solidity
euint8 v = FHE.fromExternal(encVote, proof);
for (uint8 j = 0; j < 4; j++) {
    ebool hit = FHE.eq(v, FHE.asEuint8(j));
    r.voteCount[j] = FHE.add(r.voteCount[j], FHE.select(hit, ONE, ZERO));
    FHE.allowThis(r.voteCount[j]);
}
```

An out-of-range vote (4 to 255) matches no seat and counts as a blank vote, so malformed inputs cannot break the tally.

### Reveal and verification

1. After the vote deadline, `requestReveal` marks `imposterSeat`, `wordIndex` and the 4 `voteCount` handles as publicly decryptable (`FHE.makePubliclyDecryptable`).
2. Anyone fetches the cleartext values and the KMS decryption proof from the Zama relayer (`publicDecrypt` in the relayer SDK).
3. `finalizeReveal` submits the values with the proof. The contract verifies the signatures (`FHE.checkSignatures`) before using them, so nobody can submit a fake result.
4. The contract computes the winner from the verified values and settles.

Confirm the exact function names against the current Zama Solidity guide before coding, since the decryption API has changed across FHEVM versions.

### What stays public by design

- Who joined and their seat order.
- Clue words, since they are meant to be read by everyone.
- Who has voted (not for whom).

### Known leakage and mitigations

| Leak | Risk | Mitigation |
| --- | --- | --- |
| A player screenshots their card and shares it | Collusion between players | Out of scope; same as any party game |
| Timing of card decryption | None; every player decrypts a card | All 4 cards exist, so decrypting reveals nothing |
| Gas used by `vote` | None | Every vote runs the same 4-step loop |

## Smart contract architecture

Three contracts on Sepolia: `ImposterGame` holds rooms and all FHE logic, `MockYieldVault` is an ERC-4626 vault with a fixed demo APY, and `TestUSD` is a mintable ERC-20 faucet token.

### Contracts

| Contract | Purpose | Key dependencies |
| --- | --- | --- |
| `ImposterGame.sol` | Rooms, phases, cards, votes, reveal, settlement | `@fhevm/solidity` (`FHE`, `euint8`, `ebool`, `externalEuint8`), Zama Sepolia config |
| `MockYieldVault.sol` | ERC-4626 vault; `totalAssets` grows at a set rate per second | OpenZeppelin `ERC4626` |
| `TestUSD.sol` | 6-decimal ERC-20 with a public `faucet()` (1,000 per call) | OpenZeppelin `ERC20` |

### Room storage

```solidity
enum Phase { Lobby, Clues, Voting, Revealing, Settled, Cancelled }

struct Room {
    Phase phase;
    uint256 stake;
    address[4] players;
    uint8 joined;
    uint256 shares;            // vault shares held for this room
    uint64 lobbyDeadline;
    uint64 clueDeadline;
    uint64 voteDeadline;
    euint8 imposterSeat;
    euint8 wordIndex;
    euint8[4] cards;
    euint8[4] voteCount;
    string[4] clues;
    bool[4] hasClued;
    bool[4] hasVoted;
    uint8 revealedImposter;    // set after verified reveal
    uint8 revealedWord;
    uint8[4] revealedVotes;
}

mapping(uint256 => Room) private rooms;
```

### Functions

| Function | Phase | Who | What it does |
| --- | --- | --- | --- |
| `createRoom(uint256 stake)` | none to Lobby | Anyone | Creates a room; caller does not auto-join |
| `joinRoom(uint256 roomId)` | Lobby | Anyone, once | Pulls `stake`, deposits to vault, assigns next seat; 4th join calls `_deal` and moves to Clues |
| `_deal(roomId)` | internal | Contract | Draws imposter and word, builds 4 cards with ACL |
| `getMyCard(uint256 roomId)` | Clues onward | Player | Returns the caller's card handle for user decryption |
| `submitClue(roomId, string clue)` | Clues | Seated player, in seat order | Stores clue; after seat 3 or deadline moves to Voting |
| `skipClue(roomId)` | Clues | Anyone, after deadline | Marks the current seat's clue empty and advances |
| `vote(roomId, externalEuint8 v, bytes proof)` | Voting | Seated player, once | Adds the encrypted vote to the tally |
| `requestReveal(roomId)` | Voting to Revealing | Anyone, after all votes or deadline | Makes 6 handles publicly decryptable |
| `finalizeReveal(roomId, cleartexts, proof)` | Revealing to Settled | Anyone | Verifies KMS proof, computes winner, settles funds |
| `cancelRoom(roomId)` | Lobby to Cancelled | Anyone, after lobby deadline | Refunds joined players |
| `getRoom(roomId)` | any | View | Returns public fields for the UI |

### Events

`RoomCreated`, `PlayerJoined(roomId, seat, player)`, `Dealt(roomId)`, `ClueSubmitted(roomId, seat, clue)`, `Voted(roomId, seat)`, `RevealRequested(roomId)`, `Settled(roomId, imposterSeat, wordIndex, crewWon, yieldPerWinner)`, `Cancelled(roomId)`.

### Winner logic (on verified cleartexts)

```solidity
uint8 top; uint8 topCount; bool tie;
for (uint8 j = 0; j < 4; j++) {
    if (votes[j] > topCount) { topCount = votes[j]; top = j; tie = false; }
    else if (votes[j] == topCount && topCount > 0) { tie = true; }
}
bool crewWon = !tie && topCount > 0 && top == imposter;
```

### Phase state machine

&#91;embedded content: room phases · 5 states plus cancel\]

Every transition is either a player action or a public deadline, so no room can get stuck; any address can push a room forward once its deadline passes.

## Yield vault and settlement

Stakes earn yield in a mock ERC-4626 vault during the round; at settlement each player gets exactly their principal back and the winning side splits everything above it.

### Vault behaviour

- `MockYieldVault` holds `TestUSD`. Its `totalAssets()` returns deposits plus `elapsedSeconds * ratePerSecond`, funded from a pre-minted reserve held by the vault.
- Demo rate: 0.5% of deposits per minute, so a 5-minute round on a 40 USD pot shows about 1 USD of visible yield. The README states clearly that this is an accelerated testnet rate.
- Each room tracks its own vault `shares`, so rooms never mix funds.

### Settlement math

```solidity
uint256 assets = vault.redeem(r.shares, address(this), address(this));
uint256 principal = r.stake * 4;
uint256 yieldAmt = assets > principal ? assets - principal : 0;

for (uint8 i = 0; i < 4; i++) token.safeTransfer(r.players[i], r.stake);

if (crewWon) {
    uint256 each = yieldAmt / 3;
    for (uint8 i = 0; i < 4; i++) if (i != imposter) token.safeTransfer(r.players[i], each);
    dust = yieldAmt - each * 3;
} else {
    token.safeTransfer(r.players[imposter], yieldAmt);
}
```

- Rounding dust (at most 2 units) goes to a `treasury` address.
- If the vault returns less than principal (impossible with the mock, possible with a real vault), every player gets `assets / 4` and no yield is paid.
- Settlement uses checks-effects-interactions: phase is set to `Settled` before any transfer, and the function is `nonReentrant`.

### Incentive check

| Role | Wins | Loses |
| --- | --- | --- |
| Imposter | 100% of the yield | Nothing (principal returned) |
| Crew member | 1/3 of the yield | Nothing (principal returned) |

The imposter's payout is 3 times a crew member's, which rewards the harder role.

### Stretch: confidential tokens

Wrap `TestUSD` into an ERC-7984 confidential token with OpenZeppelin Confidential Contracts, so stakes and payouts are encrypted balances. Only attempt this after the core game is live on Sepolia.

## Frontend

A React + Vite single-page app with 6 screens; every FHE wait is shown as a game moment, never as a raw transaction hash.

### Stack

| Layer | Choice |
| --- | --- |
| Framework | React 18 + Vite + TypeScript |
| Wallet | RainbowKit + wagmi + viem (reads), ethers v6 (writes, matching Zama examples) |
| FHE client | `@zama-fhe/relayer-sdk` for encrypted inputs, user decryption and public decryption |
| Styling | Tailwind CSS + Framer Motion for card flips |
| Live updates | Contract events via viem `watchContractEvent`, polling fallback every 4 seconds |
| Hosting | Vercel |

### Screens

| Screen | What the player sees | FHE moment hidden behind it |
| --- | --- | --- |
| Home | Create room, join by code, faucet button, how-to-play | None |
| Lobby | 4 seats filling up, stake amount, live yield ticker starting | Approve + deposit |
| Your card | Face-down card; tap to flip; shows the word or "YOU ARE THE IMPOSTER" | EIP-712 signature + user decryption (3 to 10 s) shown as a shuffle animation |
| Clues | Turn order, clue input for the active seat, other players' clues appear live | None |
| Vote | 4 player avatars; tap one; "vote sealed" stamp | Client-side encryption + input proof |
| Reveal | Votes count up one by one, imposter card flips, word shown, payouts per player, link to the settle transaction | Public decryption + proof verification |

### UX rules

- Never show ciphertext handles or the word "decrypt" in the main UI. A "How it's private" drawer explains FHE for judges.
- Every pending step has a themed loading state: "Shuffling cards...", "Sealing your vote...", "Counting votes...".
- The yield ticker counts up live in the lobby and during play, using the vault rate, so the no-loss stake feels real.
- One-click faucet on Home so judges can test with fresh wallets.
- Mobile-friendly layout, since the demo uses 4 browser windows side by side.
- A "Verify this round" panel on the Reveal screen links each revealed value to its onchain event.

## Testing, security and edge cases

The test suite runs on the FHEVM Hardhat plugin's mock mode and must pass in full before the Sepolia deploy on day 3.

### Contract tests (Hardhat + `@fhevm/hardhat-plugin`)

- [ ] Join: correct stake pulled, seat assigned, 5th join reverts, double join reverts
- [ ] Deal: exactly one of 4 decrypted cards equals `IMPOSTER_CARD`; the other 3 equal the same word index
- [ ] ACL: player A cannot decrypt player B's card; non-players cannot decrypt any card
- [ ] Randomness: across 50 dealt rooms, every seat is the imposter at least once
- [ ] Clues: out-of-turn clue reverts; clue over 24 bytes reverts; skip works only after deadline
- [ ] Votes: double vote reverts; non-player vote reverts; out-of-range vote counts as blank
- [ ] Tally: crew win, imposter win, tie, zero votes each produce the right winner
- [ ] Reveal: `finalizeReveal` with tampered cleartexts or a bad proof reverts
- [ ] Settlement: principals exact, yield split exact, dust to treasury, second settle reverts
- [ ] Cancel: works only in Lobby after deadline; refunds every joined player

### Security checklist

- [ ] No secret ever stored or emitted in plaintext before reveal
- [ ] Every new ciphertext gets `FHE.allowThis`; only the intended address gets `FHE.allow`
- [ ] No `FHE.allow` on `imposterSeat`, `wordIndex` or `voteCount` to any player
- [ ] Revealed values used only after `FHE.checkSignatures` passes
- [ ] `nonReentrant` on join, cancel and settle; phase updated before transfers
- [ ] `SafeERC20` for every transfer
- [ ] Deadlines checked with `block.timestamp`, so no room can be locked forever

### Edge cases

| Case | Expected behaviour |
| --- | --- |
| Two seats tie for most votes | Imposter wins |
| Nobody votes | Imposter wins (top count is 0) |
| Imposter votes for a crew member | Normal vote; may help the imposter |
| A player leaves mid-game | Clue skipped, vote missing; game still settles |
| Relayer down at reveal | Any player can retry `requestReveal` and `finalizeReveal` later; funds stay safe in the vault |
| Vault returns less than principal | Pro-rata refund, no yield |

### Frontend checks

- [ ] Full round played with 4 wallets on Sepolia, recorded as a screen capture
- [ ] Refresh during any phase restores the correct screen from chain state
- [ ] Wrong network prompts a switch to Sepolia

## Judging criteria mapping

Each of the 6 Season 5 criteria maps to a concrete feature and a piece of evidence the judges can check in under a minute.

| Criterion | Judges' question | Our feature | Evidence to show |
| --- | --- | --- | --- |
| Gameplay and UX | Is it fun and intuitive; does encrypted state feel simple? | A known party game; card flip, sealed-vote stamp, counting reveal | Live Vercel link; 30 seconds of real play in the video |
| Confidentiality design | What stays encrypted, does it matter, would it break if public? | Imposter seat, word, cards and votes are all FHE; contract never knows the imposter | README "What's encrypted" table; video shows 4 screens with different cards |
| Fairness | Is randomness onchain and verifiable? | `FHE.randEuint8` for imposter and word; KMS-verified public reveal | "Verify this round" panel linking the `Settled` event |
| Functionality | Does a full round work end to end on Sepolia? | Join, deal, clue, vote, reveal, settle with 4 wallets | Verified contract addresses on Sepolia Etherscan; recorded full round |
| Demo quality | Does the 3-minute video communicate the game? | Scripted video (section below), real voice | Video link in the README and X post |
| Code quality | Clean, tested, documented? | Mock-mode test suite, NatSpec on every function, CI on GitHub Actions | Test badge, coverage report, README architecture diagram |

### The one-line pitch for judges

In every online imposter game, the server knows who the imposter is. In Imposter Yield, nobody does: not the players, not the contract, not us.

## Build plan, submission and demo

The contract is live on Sepolia by the end of December 10, the full round is playable by December 12, and everything is submitted on December 14, hours before the 23:59 AOE close.

### 7-day plan

| Day | Date | Deliverable | Done when |
| --- | --- | --- | --- |
| 1 | Mon Dec 8 | Repo from the Zama Hardhat template; `TestUSD`, `MockYieldVault`; `ImposterGame` join + deal | Mock test proves exactly one imposter card |
| 2 | Tue Dec 9 | Clues, encrypted voting, tally, reveal, settlement | All contract tests in the checklist pass |
| 3 | Wed Dec 10 | Deploy and verify on Sepolia; one full round via Hardhat tasks | Settled event on Sepolia Etherscan |
| 4 | Thu Dec 11 | Frontend: Home, Lobby, Your card (user decryption working) | 4 wallets see their own cards in the browser |
| 5 | Fri Dec 12 | Frontend: Clues, Vote, Reveal; deploy to Vercel | Full round played in 4 browser windows |
| 6 | Sat Dec 13 | Polish animations, yield ticker, "How it's private" drawer; README; CI | A friend plays without help |
| 7 | Sun Dec 14 | Record video, publish X post, submit form | Submission confirmation by 18:00 IST |

**Cut order if behind schedule:** Undercover mode first, then confidential tokens, then the yield ticker animation. Never cut: Sepolia deploy, encrypted cards, encrypted votes, verified reveal, README, video.

### Submission checklist

- [ ] Public GitHub repo with contracts, tests, frontend and MIT license
- [ ] Verified Sepolia addresses for all 3 contracts listed in the README
- [ ] Live Vercel URL
- [ ] README: pitch, what's encrypted and why, architecture diagram, setup steps, how to play, test command, the accelerated-yield note
- [ ] 3-minute video, recorded by you with your own voice, uploaded unlisted on YouTube
- [ ] X post with the video, live link and repo, tagging @zama
- [ ] Submission form filled in, with all links checked from a logged-out browser

### 3-minute video script

| Time | Show | Say |
| --- | --- | --- |
| 0:00 to 0:20 | Your face, then Etherscan storage | "On a normal blockchain, anyone can read who the imposter is." |
| 0:20 to 0:45 | Home screen and lobby | The game, the no-loss stake and the tagline |
| 0:45 to 2:00 | 4 browser windows: join, card flips, clues, votes | Narrate the round; point at the one window that shows "YOU ARE THE IMPOSTER" |
| 2:00 to 2:30 | Reveal screen and "Verify this round" panel | Votes count up, imposter revealed, payouts, proof verified onchain |
| 2:30 to 2:50 | "What's encrypted" table | Cards, votes and the imposter seat are FHE; the contract never knew |
| 2:50 to 3:00 | Links | Live URL and repo |

### Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Relayer or Sepolia slow on demo day | Video stalls | Record the full round on day 5 as a backup clip |
| Decryption API differs from this PRD | Day 2 slips | Read the current Zama Solidity guide and FHEVM examples first on day 1 |
| 4-wallet testing is slow | Bugs found late | Hardhat task scripts that play all 4 seats automatically |
| Gas limits on the deal or vote loops | Transactions revert | Loops are fixed at 4; measure gas on day 3 and keep `euint8` everywhere |
| Scope creep | Nothing finished | Follow the cut order above |

### Resources

- Zama Protocol documentation and Quick Start Tutorial
- FHEVM Hardhat template and FHEVM examples (encrypted randomness, user decryption, public decryption)
- OpenZeppelin Confidential Contracts (stretch only)
- Support: developer@zama.org and the Zama Community Forum
