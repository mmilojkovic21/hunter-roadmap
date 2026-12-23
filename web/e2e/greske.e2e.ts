import { expect, test } from "./helpers";

// Greška učitavanja: poruka na srpskom i „Pokušaj ponovo” koji stvarno ponovo učita stranu.
test("pad servera na strani poglavlja: jasna poruka, pa ponovni pokušaj otvara poglavlje", async ({ page }) => {
  await page.route("**/api/chapters/0.2", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: '{"title":"Internal Server Error"}' }));
  await page.goto("/chapters/0.2");

  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Server trenutno ne odgovara", { timeout: 10_000 });
  await expect(alert).not.toContainText("Internal");

  await page.unroute("**/api/chapters/0.2");
  await alert.getByRole("button", { name: "Pokušaj ponovo" }).click();
  await expect(page.getByRole("heading", { name: "Promenljive i tipovi" })).toBeVisible();
});
