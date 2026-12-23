import { expect, test } from "./helpers";

// Jezik interfejsa (lib/i18n.ts): izbor se pamti na uređaju i ponovo učita stranu, a server po Accept-Language
// vraća nazive na istom jeziku. Sadržaj lekcije je na jeziku paketa, i to piše na strani.
test.describe("jezik", () => {
  test("Podešavanja: engleski važi na svim stranama i posle osvežavanja, pa nazad na srpski", async ({ page }) => {
    await page.goto("/settings");
    await page.locator("main").getByRole("button", { name: "English" }).click();
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    await page.goto("/map?r=0");
    await expect(page.getByRole("heading", { name: "Skill map" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Programming from scratch/ })).toBeVisible();   // naziv sa servera

    await page.goto("/chapters/0.1");
    await expect(page.getByRole("heading", { name: "How a computer works" })).toBeVisible();
    await expect(page.getByText("This chapter's content is in Serbian for now.")).toBeVisible();

    await page.getByRole("banner").getByRole("button", { name: "Srpski" }).click();
    await expect(page.getByRole("heading", { name: "Kako radi računar" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "sr-Latn");
  });

  test("Prijava: jezik se bira i pre prijave", async ({ page, context }) => {
    await context.clearCookies();
    await page.goto("/login");
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
  });
});
