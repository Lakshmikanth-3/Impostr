# Submission kit

Deadline: December 14, 2026, 23:59 AOE.

## Checklist

- [ ] Contracts deployed and verified on Sepolia (`npm run deploy:sepolia`, then `npx hardhat etherscan-verify --network sepolia`)
- [ ] Relayer proxy deployed with your Zama API key (`supabase functions deploy relayer --no-verify-jwt`)
- [ ] `supabase/schema.sql` run in the Supabase project
- [ ] Frontend hosted (e.g. Vercel: root `frontend`, build `npm run build`, output `dist`, env vars from `.env.example`)
- [ ] One full 4-wallet round played on Sepolia; settlement tx linked in the README
- [ ] README: live link, contract addresses, video link
- [ ] Disclaimer visible in the app footer and README ✓
- [ ] Project name contains no "Zama" ✓
- [ ] Submitted once, from the email tied to the Zama API key
- [ ] 3-minute video with your own voice
- [ ] X thread posted

## Video script (about 3 minutes)

1. **0:00 Hook (15 s).** "Four players. One imposter. Nobody, not even the contract's deployer, knows who it is."
2. **0:15 The game (30 s).** Show the landing page and How to Play: secret word, clues, vote, yield.
3. **0:45 Live round (75 s).** Four wallets join a room. Reveal your card (wallet signature, then the word). Give clues. Seal a vote and point out that only "voted" is public.
4. **2:00 The reveal (30 s).** Press "Verify the result": the contract checks the KMS decryption proof before anything is shown. Play the reveal.
5. **2:30 Privacy (20 s).** Wallet page: decrypt your private ctUSD payout. Mention ERC-7984 and what stays public (Privacy Center).
6. **2:50 Close (10 s).** GitHub link and the disclaimer.

## X thread draft

1. I built Imposter Yield: a 4-player social deduction game where the imposter, the secret word and every vote are encrypted on-chain with FHE. 🧵
2. When the 4th player joins, the contract draws an encrypted random imposter and word. Each player can decrypt only their own card.
3. Votes are encrypted in the browser and counted while still encrypted. Only the final totals are ever opened.
4. The result comes with a decryption proof that the contract checks before paying anyone. No proof, no result.
5. Stakes earn yield while you play. Everyone gets their stake back; winners split the yield, paid in a confidential ERC-7984 token.
6. Code: https://github.com/Lakshmikanth-3/Impostr · Not audited, endorsed or operated by Zama. Testnet only.
