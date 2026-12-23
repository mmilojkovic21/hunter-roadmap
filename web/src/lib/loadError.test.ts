import { describe, expect, it } from "vitest";
import { ApiError } from "../api";
import { describeError } from "./loadError";

describe("describeError", () => {
  it("pad servera: poruka na srpskom i ponovni pokušaj, bez engleskog teksta sa servera", () => {
    const e = describeError(new ApiError(500, "Internal Server Error"));
    expect(e.retry).toBe(true);
    expect(e.title + e.text).not.toContain("Internal");
  });

  it("nema mreže: fetch baca TypeError", () => {
    expect(describeError(new TypeError("Failed to fetch")).title).toBe("Nema veze sa serverom");
  });

  it("greška validacije zadržava opis sa servera i ne nudi ponovni pokušaj", () => {
    const e = describeError(new ApiError(400, "Poglavlje 0.1: test mora imati 5 pitanja."));
    expect(e).toMatchObject({ text: "Poglavlje 0.1: test mora imati 5 pitanja.", retry: false });
  });
});
