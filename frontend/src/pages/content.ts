import type { Kind } from "../lib/characters";

export const HOW_TO: { t: string; d: string; kind: Kind }[] = [
  { t: "Join the table", d: "4 to 10 players put in the same stake, sent as an encrypted cUSDT transfer.", kind: "detective" },
  { t: "Get your secret", d: "Everyone gets the same secret word, except the imposter (2 imposters at 8-10 players), whose card says \"you are the imposter\". Only you can open your card.", kind: "ninja" },
  { t: "Give your clues", d: "Take turns giving one public word that proves you know the secret without giving it away. Two clue rounds go around the table before the first vote.", kind: "scientist" },
  { t: "Vote someone out", d: "Seal an encrypted vote. The most-voted player is out and only their role is revealed. If an imposter is still in, play another clue round and vote again.", kind: "robot" },
  { t: "Win the yield", d: "Everyone gets their stake back. The winning side splits the yield the stakes earned.", kind: "pirate" },
];

export const FAQ: { q: string; a: string }[] = [
  { q: "Do I need a crypto wallet?", a: "To play for real, yes: any Ethereum wallet (like MetaMask) on the Sepolia testnet. The demo needs no wallet at all." },
  { q: "Is this real money?", a: "No. It runs on Sepolia with test tokens: Zama's test cUSDT, or Aave's test LINK in the quick game. They have no value." },
  { q: "Can another player see my secret?", a: "No. Your card is encrypted on-chain and only your wallet is allowed to decrypt it." },
  { q: "Can the game creator see my secret?", a: "No. The imposter and word are drawn with on-chain encrypted randomness. Nobody, including the deployer, can read them before the reveal." },
  { q: "Can anyone see my vote?", a: "No. Votes are counted while still encrypted. Only the final totals per player are ever opened. The one exception is arithmetic: if you are the only person who votes in a round, the total shows your choice." },
  { q: "How many players can play?", a: "The party game takes 4 to 10 players. The quick game is always exactly 4." },
  { q: "Can I play alone?", a: "Yes. On the Play page, press Play now with bots. Bots take the other seats and play a real party game on Sepolia: they decrypt their own cards, give clues, cast encrypted votes and run the proof checks. The bots are temporary test wallets kept in your browser, so keep the room's tab open. Because your browser holds their keys, bot games are for practice, and nobody should send those wallets anything of value." },
  { q: "How many rounds are there?", a: "Party game: 2 clue rounds, then a vote. If an imposter is still in, there is 1 more clue round and another vote, up to 1 vote round at 4 players, 2 at 5-6, 3 at 7-8 and 4 at 9-10. The quick 4-player game has 1 clue round and 1 vote." },
  { q: "How many imposters are there?", a: "1 imposter at 4-7 players, 2 imposters at 8-10 players. The two never get the same seat." },
  { q: "What happens to a player who is voted out?", a: "Only their role is revealed (crew or imposter), with a decryption proof. They can't give clues or vote any more, but they still get their stake back and win if their side wins." },
  { q: "How is the imposter chosen?", a: "The contract draws encrypted random seats for the imposters and an encrypted random word (one of 32) when the game starts." },
  { q: "Who wins?", a: "The crew wins when every imposter has been voted out. The imposters win if any of them is still in when the vote rounds run out. A tie in a vote removes nobody." },
  { q: "Do I get my stake back?", a: "Yes. Every player gets their full stake back, win or lose. Only the yield goes to the winning side." },
  { q: "Where does the yield come from?", a: "In the main game it is simulated: a fixed, accelerated test rate (0.5% of the stakes per minute, for up to 20 minutes), paid from a cUSDT reserve we put in the game contract. In the quick game it is real: the stakes are lent to Aave V3 on Sepolia as test LINK, and the winners share the interest Aave pays, which is small over a short round." },
  { q: "What if Aave can't pay at the reveal?", a: "In the quick game the stakes are withdrawn from Aave at the reveal. If Aave is short of cash, that transaction is refused and the room waits in the reveal stage. Nothing is lost: try Verify the result again later." },
  { q: "What is cUSDT?", a: "Zama's official confidential USDT on Sepolia (an ERC-7984 token). You stake it and you are paid in it. Balances and transfer amounts are encrypted, and only you can see yours. The app gives you 1,000 for free, and they have no value. The quick game pays in cLINK the same way." },
  { q: "Why do I confirm a few things before my first game?", a: "A free signature lets your browser decrypt your own cUSDT balance, to check you can cover the stake. Then you confirm getting free cUSDT, letting the game take your stake (this lasts 30 days), and taking your seat. Later games need fewer steps." },
  { q: "What if someone doesn't give a clue?", a: "The clue round has a 10-minute timer. When it runs out, anyone can skip the missing clues so the game keeps moving." },
  { q: "What if someone doesn't vote?", a: "Voting closes after its timer. Missing votes simply don't count." },
  { q: "What if not enough players join?", a: "In the party game the host can start once 4 players are in. If fewer than 4 join within 30 minutes, anyone can cancel the room and everyone gets their stake back." },
  { q: "How do I know the result wasn't faked?", a: "The final values come with a decryption proof from Zama's key management network. The contract checks that proof before it pays anyone. The app shows no result until that check passes." },
  { q: "Do the characters matter?", a: "No. Characters and names are just for looks. They never change your chances." },
  { q: "Why does Etherscan show my moves as \"Redeem Delegations\"?", a: "Your MetaMask account is a smart account (EIP-7702). It sends each game action through MetaMask's DelegationManager contract, which then calls the game. The game call is inside that transaction, and the game contract's events show the move as usual." },
  { q: "Is this run by Zama?", a: "No. This project is not audited, endorsed or operated by Zama. Use at your own risk." },
  { q: "Has it been audited?", a: "No. It is a hackathon project on a testnet. Do not use it with real funds." },
];
