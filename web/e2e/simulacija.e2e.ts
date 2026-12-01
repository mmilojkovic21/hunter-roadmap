import { expect, test } from "./helpers";

// Simulacija intervjua (faza 3, stavka 9): 10 kartica i zadatak na tabli, samoocena, izveštaj i istorija.
test("simulacija: tajmer, kartice i tabla, pa izveštaj po oblastima u istoriji", async ({ page }) => {
  await page.goto("/simulation");
  await page.getByRole("button", { name: "Započni simulaciju" }).click();

  await expect(page.getByRole("timer")).toHaveText(/^4[45]:\d\d$/);
  // Prsten tajmera: na početku skoro pun, a crveni puls tek u poslednjem minutu.
  await expect(page.locator(".sim-ring")).toBeAttached();
  await expect(page.locator(".sim-clock")).not.toHaveClass(/sim-danger/);
  await expect(page.getByText("1 / 11")).toBeVisible();   // 10 kartica + zadatak na tabli

  for (let i = 0; i < 11; i++) {
    await page.getByRole("button", { name: "Otkrij odgovor" }).click();
    await expect(page.getByRole("region", { name: "Odgovor" })).toBeVisible();
    await page.getByRole("button", { name: "Znao sam" }).click();
  }

  await page.getByRole("button", { name: "Završi i vidi izveštaj" }).click();
  const report = page.getByRole("region", { name: "Izveštaj" });
  await expect(report).toContainText("100%");
  await expect(report.getByRole("progressbar").first()).toHaveAttribute("aria-valuenow", "100");
  await expect(page.getByRole("region", { name: "Istorija" }).getByRole("row")).toHaveCount(2);   // zaglavlje + jedna simulacija
});
