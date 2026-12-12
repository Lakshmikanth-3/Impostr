import { describe, expect, it } from "vitest";
import { friendlyError } from "../game";

describe("friendlyError", () => {
  it("explains a rejected wallet request", () => {
    expect(friendlyError({ code: "ACTION_REJECTED" })).toMatch(/rejected/);
    expect(friendlyError({ code: 4001 })).toMatch(/rejected/);
  });
  it("maps contract custom errors by name", () => {
    expect(friendlyError({ revert: { name: "BadSize" } })).toMatch(/4 to 10/);
    expect(friendlyError({ message: "reverted with custom error 'NotEnoughPlayers()'" })).toMatch(/At least 4/);
  });
  it("explains common chain failures", () => {
    expect(friendlyError({ message: "insufficient funds for gas" })).toMatch(/Sepolia ETH/);
    expect(friendlyError({ message: "ERC20InsufficientBalance" })).toMatch(/Not enough/);
    expect(friendlyError({ message: "request timed out" })).toMatch(/taking too long/);
  });
  it("explains a move the game has already moved past", () =>
    expect(friendlyError({ shortMessage: "missing revert data" })).toMatch(/already moved past/));
  it("shortens long unknown messages", () => {
    const out = friendlyError(new Error("x".repeat(500)));
    expect(out.length).toBeLessThanOrEqual(221);
  });
});
