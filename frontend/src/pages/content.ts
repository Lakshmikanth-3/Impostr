import type { Kind } from "../components/Avatar";

export const HOW_TO: { t: string; d: string; kind: Kind }[] = [
  { t: "Join the table", d: "Four players put in the same test stake. It goes into a yield vault.", kind: "detective" },
  { t: "Get your secret", d: "Three players get the same secret word. One gets \"you are the imposter\". Only you can open your card.", kind: "ninja" },
  { t: "Give your clue", d: "Take turns giving one public word that proves you know the secret without giving it away.", kind: "scientist" },
  { t: "Find the imposter", d: "Seal an encrypted vote for who you think is lying. Nobody ever sees your individual vote.", kind: "robot" },
  { t: "Win the yield", d: "Everyone gets their stake back. The winning side splits the yield the stakes earned.", kind: "pirate" },
];

export const FAQ: { q: string; a: string }[] = [
  { q: "Do I need a crypto wallet?", a: "To play for real, yes: any Ethereum wallet (like MetaMask) on the Sepolia testnet. The demo needs no wallet at all." },
  { q: "Is this real money?", a: "No. It runs on Sepolia with test tokens: tUSD from our faucet, or Aave's test LINK through Aave's public faucet. They have no value." },
  { q: "Can another player see my secret?", a: "No. Your card is encrypted on-chain and only your wallet is allowed to decrypt it." },
  { q: "Can the game creator see my secret?", a: "No. The imposter and word are drawn with on-chain encrypted randomness. Nobody, including the deployer, can read them before the reveal." },
  { q: "Can anyone see my vote?", a: "No. Votes are counted while still encrypted. Only the final totals per player are ever opened." },
  { q: "How is the imposter chosen?", a: "The contract draws an encrypted random seat (0–3) and an encrypted random word (one of 32) when the fourth player joins." },
  { q: "Who wins?", a: "The crew wins if the imposter gets strictly more votes than every other player. A tie, or anyone else on top, means the imposter got away." },
  { q: "Do I get my stake back?", a: "Yes. Every player gets their full stake back, win or lose. Only the yield goes to the winning side." },
  { q: "Where does the yield come from?", a: "You choose on the Play page. Fast demo yield (tUSD) uses a test vault that pays a fixed accelerated rate from its own reserve, so the yield is simulated. Real Aave yield (LINK) lends the stakes to Aave V3 on Sepolia as test LINK (Aave's Sepolia stablecoins are over their supply caps) and pays the real interest they earn, which is small over a short round." },
  { q: "What if Aave can't pay at the reveal?", a: "In the Aave game the stakes are withdrawn from Aave at the reveal. If Aave is short of cash, that transaction is refused and the room waits in the reveal stage. Nothing is lost: try Verify the result again later." },
  { q: "What is ctUSD?", a: "Payouts are sent as ctUSD, a confidential ERC-7984 token that wraps tUSD. Your ctUSD balance is encrypted; only you can see it." },
  { q: "What if someone doesn't give a clue?", a: "The clue round has a 10-minute timer. When it runs out, anyone can skip the missing clues so the game keeps moving." },
  { q: "What if someone doesn't vote?", a: "Voting closes after its timer. Missing votes simply don't count." },
  { q: "What if not enough players join?", a: "If the room doesn't fill within 30 minutes, anyone can cancel it and every joined player gets their stake back." },
  { q: "How do I know the result wasn't faked?", a: "The final values come with a decryption proof from Zama's key management network. The contract checks that proof before it pays anyone. The app shows no result until that check passes." },
  { q: "Do the characters matter?", a: "No. Characters and names are just for looks. They never change your chances." },
  { q: "Is this run by Zama?", a: "No. This project is not audited, endorsed or operated by Zama. Use at your own risk." },
  { q: "Has it been audited?", a: "No. It is a hackathon project on a testnet. Do not use it with real funds." },
];
