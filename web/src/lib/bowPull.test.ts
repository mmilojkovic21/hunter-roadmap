import { describe, expect, it } from "vitest";
import { bowPull } from "./bowPull";

describe("bowPull", () => {
  it("prazna forma: tetiva miruje", () => expect(bowPull("", "")).toBe(0));

  it("raste sa svakim znakom, email i lozinka po pola", () => {
    expect(bowPull("lovac@h", "")).toBe(0.25);
    expect(bowPull("lovac@hunter.test", "")).toBe(0.5);
    expect(bowPull("lovac@hunter.test", "1234")).toBe(0.75);
  });

  it("duga lozinka ne zateže preko kraja, pa se dužina ne vidi", () => {
    expect(bowPull("lovac@hunter.test", "12345678")).toBe(1);
    expect(bowPull("lovac@hunter.test", "x".repeat(40))).toBe(1);
  });
});
