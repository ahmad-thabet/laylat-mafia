import { expect, test } from "@playwright/test";

for (const locale of ["en", "ar"] as const) {
  test(`release notes page in ${locale}: latest open, others collapsed`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 760 });
    await page.goto(`/${locale}`);
    await page.locator(`a[href="/${locale}/releases"]`).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/releases$`));
    const toggles = page.locator("main button[aria-expanded], button[aria-expanded]").filter({ hasText: /^▸?\s*v0\./ });
    const count = await toggles.count();
    expect(count).toBeGreaterThanOrEqual(17);
    await expect(toggles.first()).toHaveAttribute("aria-expanded", "true");
    await expect(toggles.nth(1)).toHaveAttribute("aria-expanded", "false");
    await toggles.nth(1).click();
    await expect(toggles.nth(1)).toHaveAttribute("aria-expanded", "true");
    await toggles.first().click();
    await expect(toggles.first()).toHaveAttribute("aria-expanded", "false");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/releases-${locale}.png` });
  });
}
