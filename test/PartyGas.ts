import { ethers, fhevm } from "hardhat";
describe("ImposterParty gas report", function () {
  beforeEach(function () { if (!fhevm.isMock) this.skip(); });
  it("prints the gas of every step in a 10-player game", async function () {
    const s = await ethers.getSigners();
    const t = await (await ethers.getContractFactory("TestUSD")).deploy();
    const v = await (await ethers.getContractFactory("MockYieldVault")).deploy(await t.getAddress(), 83_333_333_333_333n);
    const c = await (await ethers.getContractFactory("ConfidentialTestUSD")).deploy(await t.getAddress());
    const g = await (await ethers.getContractFactory("ImposterParty")).deploy(await t.getAddress(), await v.getAddress(), await c.getAddress(), s[0].address);
    await t.mint(await v.getAddress(), 10n ** 12n);
    const G = await g.getAddress(); const gas: Record<string, bigint> = {};
    const rec = async (k: string, p: Promise<any>) => { const r = await (await p).wait(); gas[k] = (gas[k] ?? 0n) + r!.gasUsed; };
    await g.createRoom(1_000_000n, 10);
    for (let i = 1; i <= 10; i++) { await t.connect(s[i]).faucet(); await t.connect(s[i]).approve(G, 10n ** 30n); await rec(i === 10 ? "join (deal)" : "join", g.connect(s[i]).joinRoom(1)); }
    for (let round = 0; round < 4; round++) {
      for (let k = 0; k < 40; k++) { const r = await g.getRoom(1); if (Number(r.phase) !== 2) break; await rec("clue", g.connect(s[1 + Number(r.clueTurn)]).submitClue(1, "word")); }
      const r = await g.getRoom(1);
      for (let i = 0; i < 10; i++) { if (r.eliminated[i]) continue; const enc = await fhevm.createEncryptedInput(G, s[i + 1].address).add8(round + 1).encrypt(); await rec("vote", g.connect(s[i + 1]).vote(1, enc.handles[0], enc.inputProof)); }
      await rec("requestTally", g.requestTally(1));
      const d = await fhevm.publicDecrypt([...(await g.tallyHandles(1))]);
      await rec("finalizeTally", g.finalizeTally(1, d.abiEncodedClearValues, d.decryptionProof));
      const after = await g.getRoom(1);
      if (Number(after.phase) === 5) { const x = await fhevm.publicDecrypt([...(await g.roleHandle(1))]); await rec("finalizeRole", g.finalizeRole(1, x.abiEncodedClearValues, x.decryptionProof)); }
      if (Number((await g.getRoom(1)).phase) === 6) break;
    }
    if (Number((await g.getRoom(1)).phase) !== 6) throw new Error("not over " + (await g.getRoom(1)).phase);
    const f = await fhevm.publicDecrypt([...(await g.finalHandles(1))]);
    await rec("finalizeGame", g.finalizeGame(1, f.abiEncodedClearValues, f.decryptionProof));
    let total = 0n; for (const [k, v] of Object.entries(gas)) { console.log(k.padEnd(14), v.toString()); total += v; } console.log("TOTAL".padEnd(14), total.toString());
  });
});
