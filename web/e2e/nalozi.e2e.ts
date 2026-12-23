import { expect, test } from "@playwright/test";
import { E2E_EMAIL } from "./helpers";

// Nalozi (faza 3, stavka 2). Običan `test`: bez automatske prijave, jer se ovde prijava i proverava.
test.describe("nalozi", () => {
  test("bez prijave: zaštićena strana vodi na Prijavu, a registracija vraća na nju", async ({ page }) => {
    await page.goto("/map");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Prijava" })).toBeVisible();

    await page.getByRole("link", { name: "Registruj se" }).click();
    // Ista polja postoje i na Prijavi: sačekaj Registraciju, da se ne kuca u formu koja upravo nestaje.
    await expect(page.getByRole("heading", { name: "Registracija" })).toBeVisible();
    const email = `novi-${Date.now()}@hunter.test`;
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Lozinka", { exact: true }).fill("dovoljno-duga");
    await page.getByLabel("Ponovi lozinku").fill("dovoljno-duga");
    await page.getByRole("button", { name: "Napravi nalog" }).click();

    await expect(page).toHaveURL(/\/map$/);
    // Nalog i odjava su u sistemskom prozoru (dugme [ SISTEM ] u gornjoj traci, taster S).
    await expect(page.getByRole("navigation", { name: "Glavni meni" })).toBeVisible();
    await page.getByRole("button", { name: /SISTEM/ }).click();
    const sys = page.getByRole("dialog", { name: "Sistemski prozor" });
    await expect(sys).toContainText(email);
    await sys.getByRole("button", { name: "Odjava" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("pogrešna lozinka i kratka lozinka daju poruku na srpskom", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(E2E_EMAIL);
    await page.getByLabel("Lozinka").fill("pogresna-lozinka");
    // Logo je luk koji prati unos: puna forma = zategnuta tetiva (lib/bowPull.ts).
    await expect(page.locator(".auth-brand")).toHaveAttribute("style", /--pull:\s*1/);
    await page.getByRole("button", { name: "Prijavi se" }).click();
    await expect(page.getByRole("alert")).toContainText("Pogrešan email ili lozinka.");
    await expect(page.locator(".auth-brand")).toHaveClass(/bow-slack/);

    await page.goto("/register");
    await expect(page.getByRole("heading", { name: "Registracija" })).toBeVisible();
    await page.getByLabel("Email").fill(`kratka-${Date.now()}@hunter.test`);
    await page.getByLabel("Lozinka", { exact: true }).fill("kratka");
    await page.getByLabel("Ponovi lozinku").fill("kratka");
    await page.getByRole("button", { name: "Napravi nalog" }).click();
    await expect(page.getByRole("alert")).toContainText("bar 8 znakova");
  });
});
