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

1. **Create a room.** A host sets the stake (default 10 USDT) and opens a room.
2. **Join and stake.** Four players join. Each stake goes straight into a yield vault.
3. **Deal.** When the 4th player joins, the contract draws the imposter seat and the word with encrypted onchain randomness and builds 4 encrypted cards.
4. **Open your card.** Each player decrypts only their own card: crew see the word, the imposter sees "YOU ARE THE IMPOSTER".
5. **Clues.** In seat order, each player submits one public clue word (max 24 characters).
6. **Vote.** Each player casts an encrypted vote for a seat. Votes are tallied while encrypted.
7. **Reveal.** The imposter seat, the word and the 4 vote totals are publicly decrypted with a KMS proof that the contract verifies.
8. **Settle.** Everyone gets their stake back as confidential cUSDT. If a single seat got the most votes and it was the imposter, the 3 crew members split the yield. Otherwise (wrong accusation, tie, or no votes) the imposter takes all of it.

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
            ┌──────────────────┐ approve + joinRoom ┌──────────────────┐
 Player ───▶│ Stake token      │───────────────────▶│   ImposterGame   │
 wallet     │ (USDTMock or     │                    │  rooms, FHE deal │
            │  LINK6)          │                    │  votes, reveal   │
            └──────────────────┘                    └────────┬─────────┘
                   ▲ redeem at settle      deposit on join   │
            ┌──────┴────────────────┐◀───────────────────────┤
            │ Yield vault (ERC-4626)│                        │ wrap pot once,
            │ MockYieldVault, or    │                        │ encrypted transfers
            │ AaveLinkVault → Aave  │              ┌─────────▼───────────┐
            └───────────────────────┘              │ ERC-7984 wrapper    │──▶ Player's private
                                                   │ official cUSDT, or  │    balance
                                                   │ cLINK               │
                                                   └─────────────────────┘
        Zama coprocessor: FHE ops + randomness · KMS: decryption proofs
```

The same `ImposterGame` contract is deployed twice, once per yield source the player can pick in the app:

| Game | Stake token | Yield | Payout token (ERC-7984) |
| --- | --- | --- | --- |
| **Main** | `USDTMock` from Zama's official Sepolia token registry | `MockYieldVault`: a clearly labelled simulated rate | **Zama's official `cUSDTMock`** |
| **Real yield** | `Link6` (Aave's test LINK in 6-decimal units) | `AaveLinkVault`: real Aave V3 interest | `ConfidentialLink6` (cLINK) |

| Contract | Purpose | Built on |
| --- | --- | --- |
| `ImposterGame.sol` | Rooms, phases, FHE dealing, encrypted voting, verified reveal, settlement | `@fhevm/solidity` 0.11 (`FHE`, `euint8`, `euint64`, `externalEuint8`), `ZamaEthereumConfig`, OpenZeppelin `ReentrancyGuard`, `SafeERC20` |
| `MockYieldVault.sol` | ERC-4626 vault whose assets grow linearly at an accelerated testnet rate (0.5% of deposits per minute), paid from a pre-funded reserve | OpenZeppelin `ERC4626` |
| `AaveLinkVault.sol` | ERC-4626 vault over LINK6 that lends every stake to Aave V3 as LINK; `totalAssets` is its aLINK balance | OpenZeppelin `ERC4626`, Aave V3 Pool |
| `Link6.sol` | Aave's 18-decimal test LINK in 6-decimal units, each backed by exactly 1e12 wei of LINK, with a faucet through Aave's | OpenZeppelin `ERC20` |
| `ConfidentialLink6.sol` | ERC-7984 wrapper of LINK6 for the real-yield game's payouts | OpenZeppelin Confidential Contracts (`ERC7984ERC20Wrapper`) |
| `TestUSD.sol`, `ConfidentialTestUSD.sol` | Our first stake and payout tokens, used by the first deployment; replaced by Zama's official USDT and cUSDT | OpenZeppelin `ERC20`, `ERC7984ERC20Wrapper` |

**Why LINK for real yield:** Aave's Sepolia USDC, USDT and DAI are all over their supply caps (USDC: about 4.98 billion supplied against a 2 billion cap), so Aave refuses new deposits. LINK has no cap. `ImposterGame` pays in encrypted 64-bit, 6-decimal amounts, so 18-decimal LINK goes through `Link6`.

**Why the official cUSDT works unchanged:** its verified source is OpenZeppelin's `ERC7984ERC20Wrapper` behind a proxy, with an owner denylist and a pause switch. `wrap`, `confidentialTransfer`, `rate` and `underlying` behave the same as our own wrapper.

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

At settlement the game redeems the vault, wraps the whole pot into the ERC-7984 token (official cUSDT in the main game) in a single call, then pays each player with an encrypted `confidentialTransfer`. The public ERC-20 transfer only ever shows the pot total, never an individual payout.

**Honest limit:** once the result is public, one round's split can be worked out from the public stake and result. What stays private is each player's running confidential balance across rounds and what they do with it afterwards.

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

- Stakes are deposited into the game's vault, and each room tracks its own vault shares, so rooms never mix funds.
- **Main game:** `MockYieldVault` pays 0.5% of deposits per minute from a pre-funded reserve. A 20 USDT pot over a 5-minute round earns about 0.5 USDT. This is an accelerated, simulated testnet rate, labelled as such in the app.
- **Real-yield game:** `AaveLinkVault` lends the stakes to Aave V3. The yield is the interest Aave actually pays, which is small over a short round (0.000112 LINK per crew member in the Sepolia test), so the app shows 6 decimals.
- If Aave is short of cash at the reveal, the withdrawal reverts, the room stays in the reveal stage, and the reveal can be retried later. Nothing is lost, but there is no automatic refund.
- At settlement each player gets exactly their stake back. If the crew wins, the 3 crew members split the yield equally. If the imposter wins, they take all of it (3 times a crew share, for the harder role).
- Rounding dust (at most 2 units) goes to a treasury address.
- If the vault ever returns less than the principal, everyone gets an equal share and no yield is paid.
- Settlement follows checks-effects-interactions: the phase is set before any transfer, and settle, join and cancel are `nonReentrant`.

| Outcome | Each crew member | Imposter |
| --- | --- | --- |
| Crew catches the imposter | 10.00 + 0.33 cUSDT | 10.00 cUSDT |
| Imposter survives | 10.00 cUSDT | 10.00 + 1.00 cUSDT |

---

## 6. Testing

The suite runs in the FHEVM Hardhat plugin's mock mode: `npm test`. **45 tests, all passing** (17 of them for the 4-10 player party game, plus a gas report). The frontend adds 22 vitest unit tests, and CI runs both suites, solhint, oxlint and the build on every push.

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
| ERC-7984 | Payouts land as confidential tokens that only the owner can decrypt |
| Aave vault (6-decimal) | Stakes lent to Aave; interest split to the crew as encrypted tokens; cash shortage makes the reveal wait and retry with nothing lost |
| Aave LINK (18-decimal) | LINK6 faucet fully backed; stakes lent as 18-decimal LINK; exact decrypted payouts for crew and imposter wins; rounding dust stays in Aave; cash-shortage retry |
| Cancel | Only in Lobby after the deadline; refunds every joined player; dealt rooms cannot be cancelled |

**On Sepolia:** full 4-player rounds settled in all three deployments, with real encryption, the real relayer and KMS proofs. See [TESTING.md](TESTING.md) for transaction links. The main game's round: [settlement](https://sepolia.etherscan.io/tx/0x9cef7c398209450fa3d54b85508a06af6bcb242ec4d0b29b73377205b0708108).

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
| 6 · Wallet | Reveal the private cUSDT (or cLINK) balance, get test tokens, pick the yield source | "Opening…" |

UX rules: no ciphertext handles or the word "decrypt" in the main flow; every wait is a themed moment; one primary action per screen; works at phone width; respects reduced-motion settings; the disclaimer is shown on every page.

---

## 8. Status (December 9, 2026)

| Item | Status |
| --- | --- |
| Contracts and ERC-7984 payouts (official cUSDT in the main game) | Done |
| Test suite (45 contract + 22 frontend tests) | Passing in CI |
| Sepolia deployment, all contracts source-verified on Sourcify | Done |
| Full rounds on Sepolia (main cUSDT game, Aave LINK game, first tUSD game) | Passed |
| React frontend wired to the contracts | Done |
| Live website | Done: https://impostr-yield.vercel.app |
| README with addresses, live link and a solo test guide | Done |
| Full round played in the browser with MetaMask | **To do (team)** |
| 3-minute video, recorded with a real voice | **To do (team)** |
| X thread | **To do (team)** |
| Submission form | **To do (team)**, once everything is final |

---

## 9. Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Relayer or Sepolia slow on demo day | Card or result decryption stalls | Decryptions retry automatically; record a full round early as a backup clip |
| Aave changes rates or caps LINK | Real yield shows near zero, or deposits fail | The main cUSDT game does not depend on Aave; the Aave mode can be hidden with one setting |
| Public RPC rate limits | Room lists or leaderboard load slowly | Log queries are paged in 45,000-block chunks; a custom RPC can be set |
| Judges can't find 3 other players | No full round played | Bot script and step-by-step guide in the README |

---

## 10. Submission checklist

- [x] Public GitHub repo with contracts, tests and MIT license
- [x] Project name without "Zama"
- [x] Disclaimer in the README and on every page of the app
- [x] ERC-7984 confidential tokens for payouts (Zama's official cUSDT)
- [x] Frontend code in the repo
- [x] Verified Sepolia addresses in the README
- [x] Live website
- [ ] 3-minute video recorded by a real person, real voice
- [ ] X thread with the video, live link and repo
- [ ] Submission form, sent once only

---

## 11. Running it

```bash
npm install
npm run compile
npm test                       # 45 tests in FHEVM mock mode

npx hardhat vars set PRIVATE_KEY   # testnet-only wallet with Sepolia ETH
npm run deploy:cusdt           # main game on Zama's official cUSDT
npm run deploy:aave            # real-yield game on Aave V3 (LINK)
node scripts/verify-sourcify.mjs

cd frontend && npm install && npm run dev   # app on http://localhost:5173
npm run e2e -- --cusdt         # a full round on Sepolia from the command line
```
