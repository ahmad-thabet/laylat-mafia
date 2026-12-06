import { expect, test } from "@playwright/test";

for (const locale of ["en", "ar"] as const) {
  test(`v0.22 night log and script collapse in ${locale}; the day/night button stays visible`, async ({ page, request }) => {
    const L = (en: string, ar: string) => (locale === "ar" ? ar : en);
    const created = await (await request.post("/api/games", { data: { storytellerName: "Host", locale } })).json();
    const code = created.code as string;
    const st = created.storytellerToken as string;
    for (const name of ["Ann", "Ben", "Cat", "Dan"]) await request.post(`/api/games/${code}/join`, { data: { name, locale } });
    expect((await request.post(`/api/games/${code}/admin/start`, { headers: { Authorization: `Bearer ${st}` }, data: {} })).status()).toBe(200);

    await page.setViewportSize({ width: 375, height: 760 });
    await page.addInitScript(([c, t]) => localStorage.setItem(`mafia:${c}:st`, t), [code, st]);
    await page.goto(`/${locale}/g/${code}`);

    const log = page.getByTestId("night-log");
    await expect(log).toBeVisible({ timeout: 15_000 });
    const logToggle = log.getByRole("button", { expanded: true }).first();
    await expect(log.locator("select").first()).toBeVisible();
    await logToggle.click();
    await expect(log.getByRole("button", { expanded: false }).first()).toBeVisible();
    await expect(log.locator("select")).toHaveCount(0);
    await log.getByRole("button", { expanded: false }).first().click();
    await expect(log.locator("select").first()).toBeVisible();

    const script = page.getByRole("region", { name: L("Script", "النص") });
    const toggle = script.getByRole("button", { expanded: true });
    await expect(script.locator("ol > li").first()).toBeVisible();
    await toggle.click();
    await expect(script.locator("ol")).toHaveCount(0);
    await expect(script.getByRole("button", { name: L("Switch to day", "التحويل إلى النهار") })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/collapse-${locale}.png` });
  });
}
