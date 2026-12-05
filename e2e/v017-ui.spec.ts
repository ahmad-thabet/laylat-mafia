import { expect, test } from "@playwright/test";

const noOverflow = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const locale of ["en", "ar"] as const) {
  test(`v0.17 help steps collapse in ${locale}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`/${locale}/help`);
    const first = page.locator("#step-1-header");
    await expect(first).toHaveAttribute("aria-expanded", "false");
    await expect(first).toContainText("1.");
    await expect(page.locator("#step-1-panel")).toBeHidden();
    await first.click();
    await expect(first).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#step-1-panel img")).toBeVisible();
    // one number per point (no doubled markers)
    expect(await page.locator("#step-1-panel ol").count()).toBe(0);
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  });

  test(`v0.17 home TV button in ${locale}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`/${locale}`);
    await page.getByRole("link", { name: locale === "ar" ? "شاشة التلفاز" : "TV screen" }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/screen`));
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  });
}

for (const start of ["dark", "light"] as const) {
  test(`v0.17 theme survives language switch from ${start}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("mafia:theme", t), start);
    await page.goto("/ar");
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    await expect.poll(theme).toBe(start);
    for (const loc of ["en", "ar"]) {
      await page.getByRole("button", { name: /Language|اللغة/ }).click();
      await expect(page).toHaveURL(new RegExp(`/${loc}(/|$)`));
      await expect.poll(theme).toBe(start);
    }
    await page.reload();
    await expect.poll(theme).toBe(start);
  });
}
