import { describe, expect, it } from "vitest";
import { fmt, roomId, short, toUnits } from "../format";

describe("format", () => {
  it("converts between display amounts and 6-decimal units", () => {
    expect(toUnits("5")).toBe(5_000_000n);
    expect(toUnits("")).toBe(0n);
    expect(fmt(5_776_157n)).toBe("5.78");
    expect(fmt(5_776_157n, 6)).toBe("5.776157");
  });
  it("shortens addresses", () => {
    expect(short("0xcbB22BB20237f8Cad2839F3Fc0C3076Db33541DA")).toBe("0xcbB2…41DA");
    expect(short()).toBe("");
  });
  it("reads room ids from links without throwing on bad ones", () => {
    expect(roomId("12")).toBe(12n);
    for (const bad of [undefined, "", "abc", "1.5", "-1", "0x1f", "9".repeat(80)]) expect(roomId(bad)).toBe(0n);
  });
});
