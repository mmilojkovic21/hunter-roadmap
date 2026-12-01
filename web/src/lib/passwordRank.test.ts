import { describe, expect, it } from "vitest";
import { passwordRank } from "./passwordRank";

describe("passwordRank", () => {
  it("kraća od 8 znakova nema rang (server je odbija)", () => {
    expect(passwordRank("")).toEqual({ segments: 0, rank: null });
    expect(passwordRank("kratka7")).toEqual({ segments: 0, rank: null });
  });

  it("8 malih slova je rang E", () => {
    expect(passwordRank("dovoljno")).toEqual({ segments: 1, rank: "E" });
  });

  it("dužina i raznovrsnost podižu rang", () => {
    expect(passwordRank("dovoljno-duga").rank).toBe("C");      // 8+, 12+, znak
    expect(passwordRank("Šifra2026senka").rank).toBe("B");     // 8+, 12+, velika i mala (i naša slova), cifra
  });

  it("dugačka i raznovrsna je S, i rang ne prelazi S", () => {
    expect(passwordRank("Senka-Monarh-2026!").rank).toBe("S");
    expect(passwordRank("Senka-Monarh-2026!").segments).toBe(6);
  });
});
