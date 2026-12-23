import { describe, expect, it } from "vitest";
import type { ChapterStatus, RegionView } from "../api";
import { currentRegion } from "./map";

const region = (code: string, percent: number, ...statuses: ChapterStatus[]) =>
  ({ code, percent, levels: [{ name: "Temelji", chapters: statuses.map((status) => ({ status })) }] }) as unknown as RegionView;

describe("currentRegion", () => {
  it("otvara region u kojem je poglavlje u toku, i kad pre njega ima neočišćenih", () => {
    expect(currentRegion([region("0", 50, "Done", "New"), region("I", 0, "InProgress")]).code).toBe("I");
  });

  it("bez poglavlja u toku otvara prvi neočišćen region", () => {
    expect(currentRegion([region("0", 100, "Done"), region("I", 0, "New")]).code).toBe("I");
  });

  it("sve očišćeno: prvi region", () => {
    expect(currentRegion([region("0", 100, "Done"), region("I", 100, "Done")]).code).toBe("0");
  });
});
