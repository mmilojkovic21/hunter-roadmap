import { describe, expect, it } from "vitest";
import { DEFAULT_SOUND, getSoundPrefs, parseSoundPrefs, setSoundPrefs, sfx, shouldPlay } from "./sfx";

describe("zvuk sistema: podešavanje", () => {
  it("bez zapisa ili uz neispravan zapis: podrazumevano (isključen)", () => {
    expect(parseSoundPrefs(null)).toEqual(DEFAULT_SOUND);
    expect(parseSoundPrefs("{nije json")).toEqual(DEFAULT_SOUND);
    expect(DEFAULT_SOUND.on).toBe(false);
  });

  it("jačina se ograniči na 0–1, a nepoznata polja se ignorišu", () => {
    expect(parseSoundPrefs('{"on":true,"volume":7}')).toEqual({ on: true, ui: true, volume: 1 });
    expect(parseSoundPrefs('{"on":"da","volume":-2,"ui":false}')).toEqual({ on: false, ui: false, volume: 0 });
    expect(parseSoundPrefs('{"volume":"glasno"}').volume).toBe(DEFAULT_SOUND.volume);
  });

  it("sitni zvuci interfejsa imaju svoj prekidač, zvuci događaja ne", () => {
    const prefs = { on: true, ui: false, volume: 0.5 };
    expect(shouldPlay(prefs, "click")).toBe(false);
    expect(shouldPlay(prefs, "nav")).toBe(false);
    expect(shouldPlay(prefs, "level")).toBe(true);
    expect(shouldPlay({ ...prefs, on: false }, "level")).toBe(false);
    expect(shouldPlay({ ...prefs, volume: 0 }, "level")).toBe(false);
  });

  it("bez Web Audio (Node, stari pregledač) zvuk se tiho preskače", () => {
    setSoundPrefs({ on: true });
    expect(getSoundPrefs().on).toBe(true);
    expect(() => sfx("level")).not.toThrow();
    setSoundPrefs({ on: false });
  });
});
