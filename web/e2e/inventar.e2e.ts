import { expect, test } from "./helpers";

// Inventar (faza 3, stavka 11): neosvojeno je „?” sa uslovom dobijanja; filteri menjaju mrežu.
test("inventar: filteri, neosvojena titula prikazuje uslov", async ({ page }) => {
  await page.goto("/inventory");
  await expect(page.getByRole("heading", { name: "Inventar" })).toBeVisible();

  const filter = page.getByRole("group", { name: "Vrsta" });
  await filter.getByRole("button", { name: "Bedževi" }).click();
  await expect(filter.getByRole("button", { name: "Bedževi" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".inv-slot").first()).toHaveAccessibleName(/^Bedž/);

  await filter.getByRole("button", { name: "Titule" }).click();
  await page.locator(".inv-slot.locked").first().click();
  const detail = page.getByRole("region", { name: "Predmet" });
  await expect(detail.getByRole("heading", { name: "?" })).toBeVisible();
  await expect(detail).toContainText("Kako se dobija");
});
