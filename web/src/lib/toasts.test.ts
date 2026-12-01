import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getToasts, pushToast, TOAST_MS, TOAST_OUT_MS } from "./toasts";

describe("toasts", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it("poruka nestaje sama: prvo izlazna animacija, pa uklanjanje", () => {
    pushToast("[ SISTEM ] Senka izvučena");
    expect(getToasts().map((t) => t.text)).toEqual(["[ SISTEM ] Senka izvučena"]);

    vi.advanceTimersByTime(TOAST_MS);
    expect(getToasts()[0].leaving).toBe(true);

    vi.advanceTimersByTime(TOAST_OUT_MS);
    expect(getToasts()).toEqual([]);
  });

  it("najviše tri poruke odjednom, najstarija ide prva", () => {
    ["a", "b", "c", "d"].forEach((t) => pushToast(t));
    expect(getToasts().map((t) => t.text)).toEqual(["b", "c", "d"]);
  });
});
