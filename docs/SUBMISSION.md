# Submission kit

Deadline: December 14, 2026, 23:59 AOE.

## Checklist

- [x] Contracts deployed to Sepolia and verified on Sourcify
- [x] API key: confirmed with Zama on 2026-12-09 that the Sepolia gaming track needs none
- [x] `supabase/schema.sql` run in the Supabase project
- [x] Frontend hosted: https://imposter-yield.vercel.app
- [x] Full rounds on Sepolia in all three games (`npm run e2e -- --cusdt` / `--aave`); settlement txs in the README and TESTING.md
- [ ] One round in the browser with MetaMask (card reveal and vote)
- [x] README: live link, contract addresses, solo test guide
- [ ] README: add the video link once uploaded
- [x] Disclaimer visible in the app footer and README
- [x] Project name contains no "Zama"
- [ ] Submitted once, from one email address (the one used to contact Zama)
- [ ] 3-minute video with your own voice
- [ ] X thread posted

## Video script (about 3 minutes)

1. **0:00 Hook (15 s).** "Four players. One imposter. Nobody, not even the contract's deployer, knows who it is."
2. **0:15 The game (30 s).** Show the landing page and How to Play: secret word, clues, vote, yield.
3. **0:45 Live round (75 s).** "Find me a game" or create a room; the other seats fill (friends, or the bots script). Reveal your card (wallet signature, then the word). Give clues. Seal a vote and point out that only "voted" is public. Mention the imposter and word come from on-chain encrypted randomness (`FHE.randEuint8`).
4. **2:00 The reveal (30 s).** Press "Verify the result": the contract checks the KMS decryption proof before anything is shown. Play the reveal.
5. **2:30 Privacy and payouts (20 s).** Wallet page: decrypt your private **cUSDT** payout, Zama's official ERC-7984 confidential USDT from the Sepolia token registry. Flip the Yield source switch to show the real Aave yield (LINK) game. Say plainly that the USDT game's yield is simulated and the Aave one is real testnet interest.
6. **2:50 Close (10 s).** GitHub link and the disclaimer.

## X thread draft

1. I built Imposter Yield: a 4-player social deduction game where the imposter, the secret word and every vote are encrypted on-chain with FHE. 🧵
2. When the 4th player joins, the contract draws an encrypted random imposter and word. Each player can decrypt only their own card.
3. Votes are encrypted in the browser and counted while still encrypted. Only the final totals are ever opened.
4. The result comes with a decryption proof that the contract checks before paying anyone. No proof, no result.
5. Stakes earn yield while you play. Everyone gets their stake back; winners split the yield, paid privately in Zama's official confidential USDT (ERC-7984).
6. Want real yield? Flip the switch and the stakes are lent to Aave V3 on Sepolia; winners split the interest Aave actually pays.
7. Play: https://imposter-yield.vercel.app · Code: https://github.com/Lakshmikanth-3/Impostr · [video] · Not audited, endorsed or operated by Zama. Testnet only.
