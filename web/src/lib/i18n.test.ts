import { describe, expect, it } from "vitest";
import { LANG, pick, plural, tr } from "./i18n";

describe("jezik interfejsa", () => {
  it("bez izbora je srpski", () => {
    expect(LANG).toBe("sr");
    expect(tr("Mapa", "Map")).toBe("Mapa");
  });

  it("bira tekst po jeziku", () => {
    expect(pick("en", "Mapa", "Map")).toBe("Map");
    expect(pick("sr", "Mapa", "Map")).toBe("Mapa");
  });

  it("engleska množina", () => {
    expect(plural(1, "card")).toBe("1 card");
    expect(plural(0, "card")).toBe("0 cards");
    expect(plural(3, "quest", "quests")).toBe("3 quests");
  });
});
