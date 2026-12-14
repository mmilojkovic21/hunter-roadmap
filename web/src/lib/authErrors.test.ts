import { describe, expect, it } from "vitest";
import { authErrorMessage } from "./authErrors";

describe("authErrorMessage", () => {
  it("prevodi kod iz Identity-ja", () => {
    expect(authErrorMessage(400, ["PasswordTooShort"])).toBe("Lozinka mora imati bar 8 znakova.");
  });

  it("za dupli nalog daje jednu poruku", () => {
    expect(authErrorMessage(400, ["DuplicateUserName", "DuplicateEmail"])).toBe("Nalog sa ovim email-om već postoji.");
  });

  it("zaključan nalog ima svoju poruku", () => {
    expect(authErrorMessage(401, ["LockedOut"])).toContain("zaključan");
  });

  it("zatvorena registracija i previše pokušaja imaju svoje poruke", () => {
    expect(authErrorMessage(400, ["RegistrationClosed"])).toContain("zatvorena");
    expect(authErrorMessage(429, ["TooManyRequests"])).toContain("Previše pokušaja");
    expect(authErrorMessage(429, [])).toContain("Previše pokušaja");
  });

  it("401 bez koda je pogrešna lozinka, a nepoznata greška opšta poruka", () => {
    expect(authErrorMessage(401, [])).toBe("Pogrešan email ili lozinka.");
    expect(authErrorMessage(500, ["Nešto"])).toBe("Sistem nije odgovorio. Pokušaj ponovo.");
  });
});
