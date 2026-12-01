import { expect, test } from "@playwright/test";
import { E2E_EMAIL, E2E_PASSWORD } from "./helpers";

// Animacije prijave i registracije („Animacije sistema”). Običan `test`: bez automatske prijave.
// Proverava se tok, ne piksel: redovi „OK” prate stvarne odgovore API-ja, pa tek onda ide dalje.
test.describe("animacije prijave", () => {
  test("registracija: rang lozinke, redovi OK, buđenje igrača, pa aplikacija", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByRole("heading", { name: "Registracija" })).toBeVisible();
    await page.getByLabel("Email").fill(`budjenje-${Date.now()}@hunter.test`);

    const lozinka = page.getByLabel("Lozinka", { exact: true });
    await lozinka.fill("kratka");
    await expect(page.locator("#pw-rank")).toHaveText("Prekratka");
    await lozinka.fill("Senka-Monarh-2026!");
    await expect(page.locator("#pw-rank")).toHaveText("Rang lozinke: S");
    await expect(page.locator(".pw-segs i.on")).toHaveCount(6);

    await page.getByLabel("Ponovi lozinku").fill("Senka-Monarh-2026!");
    await page.getByRole("button", { name: "Napravi nalog" }).click();

    const checks = page.locator(".auth-checks");
    await expect(checks).toContainText("Nalog napravljen");
    await expect(checks).toContainText("Identitet potvrđen");
    await expect(checks).toContainText("Sesija otvorena");
    await expect(page.getByText("Postao si igrač")).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("navigation", { name: "Glavni meni" })).toBeVisible();
  });

  test("prijava: greška trese prozor, uspeh daje PRISTUP ODOBREN", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(E2E_EMAIL);
    await page.getByLabel("Lozinka").fill("pogresna-lozinka");
    await page.getByRole("button", { name: "Prijavi se" }).click();
    await expect(page.getByRole("alert")).toContainText("Pogrešan email ili lozinka.");
    await expect(page.locator(".auth-shell")).toHaveClass(/auth-denied/);
    await expect(page.locator(".auth-checks")).toHaveCount(0);   // nijedan red nije potvrđen

    // Nalog može da ne postoji ako ovaj fajl ide pre ostalih; registracija je idempotentna za test.
    await page.request.post("/api/auth/register", { data: { email: E2E_EMAIL, password: E2E_PASSWORD } });
    await page.getByLabel("Lozinka").fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Prijavi se" }).click();
    await expect(page.getByText("PRISTUP ODOBREN")).toBeVisible();
    await expect(page.locator(".auth-checks")).toContainText("Identitet potvrđen");
    await expect(page).toHaveURL(/\/$/);
  });
});
