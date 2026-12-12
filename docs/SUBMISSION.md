# Submission kit

Deadline: December 14, 2026, 23:59 AOE (December 15, 5:29 PM India time).

## Checklist

- [x] Contracts deployed to Sepolia and verified on Sourcify
- [x] Stakes and payouts both in Zama's official testnet cUSDT (ERC-7984)
- [x] Live site: https://impostr-yield.vercel.app
- [x] Full games on Sepolia; transactions in [TESTING.md](TESTING.md)
- [x] README: live link, contract addresses, solo test guide
- [x] Disclaimer in the app and the README
- [x] Project name contains no "Zama"
- [ ] One game in the browser with MetaMask
- [ ] Record your own voice over the demo footage (no AI voice), under 3 minutes
- [ ] Post the video on X, tagging @zama, with #ZamaDeveloperProgram
- [ ] Submit the form once, from one email address. It cannot be edited afterwards

## Form text

**Project name:** Impostr Yield

**Description:**

> Impostr Yield is an onchain imposter party game for 4 to 10 players, live on Sepolia. Everyone stakes test cUSDT and gets a secret word, except the imposters. Players give one-word clues, then vote out the liar. Everyone gets their stake back, and the winning side splits the yield.
>
> On a normal blockchain this game cannot work, because anyone could read who the imposter is. Here the imposters, the word, each card and every vote are encrypted with Zama's FHEVM. The contract deals the cards and counts the votes without ever seeing them. Only vote totals and proven roles are opened, and the contract checks the KMS decryption proof first.
>
> Money is confidential too: stakes and payouts are encrypted ERC-7984 transfers of Zama's official testnet cUSDT. Judges can play a real game alone, because practice bots fill the empty seats. The main game's yield is simulated. A second game earns real Aave V3 testnet interest.

## X thread

1. I built Impostr Yield: an imposter party game for 4 to 10 players where the imposter, the secret word and every vote are encrypted onchain with @zama FHE. Live on Sepolia. [video] #ZamaDeveloperProgram
2. The contract draws the imposters and the word with encrypted randomness. You can decrypt only your own card. Nobody else knows who the imposter is: not the players, not the contract, not me.
3. Votes are encrypted in your browser and counted while encrypted. Only the totals are opened, with a decryption proof the contract checks before anyone is voted out.
4. Stakes and payouts are encrypted too: both use confidential cUSDT (ERC-7984). Everyone gets their stake back and the winners split the yield.
5. Play alone in a few minutes: bots fill the other seats in a real Sepolia game. https://impostr-yield.vercel.app Code: https://github.com/Lakshmikanth-3/Impostr
6. This project is not audited, endorsed or operated by Zama. Use at your own risk. Testnet only; the main game's yield is simulated.
