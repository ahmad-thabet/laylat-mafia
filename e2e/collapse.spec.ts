import { expect, test } from "@playwright/test";

for (const locale of ["en", "ar"] as const) {
  test(`v0.22 night log and script collapse in ${locale}; the day/night button stays visible`, async ({ page, request }) => {
    const L = (en: string, ar: string) => (locale === "ar" ? ar : en);
    const created = await (await request.post("/api/games", { data: { storytellerName: "Host", locale } })).json();
    const code = created.code as string;
    const st = created.storytellerToken as string;
    const names = ["Ann", "Ben", "Cat", "Dan", "Eve", "Fay", "Gus", "Hal", "Ike"];
    if (locale === "ar") names.push(...Array.from({ length: 11 }, (_, i) => `لاعب ${i + 1}`));
    const join = (name: string) => request.post(`/api/games/${code}/join`, { data: { name, locale } });
    for (const name of names.slice(0, -2)) expect((await join(name)).ok()).toBe(true);
    expect((await Promise.all(names.slice(-2).map(join))).every((res) => res.ok())).toBe(true);
    const headers = { Authorization: `Bearer ${st}` };
    expect((await request.post(`/api/games/${code}/admin/start`, { headers, data: {} })).status()).toBe(200);

    await page.setViewportSize(locale === "ar" ? { width: 360, height: 640 } : { width: 375, height: 760 });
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
    const collapsedArrow = script.getByRole("button", { expanded: false }).locator("[aria-hidden]");
    await expect(collapsedArrow).toHaveCSS("scale", L("none", "-1 1"));
    await expect(script.getByRole("button", { name: L("Switch to day", "التحويل إلى النهار") })).toBeVisible();
    const day = script.getByRole("button", { name: L("Switch to day", "التحويل إلى النهار") });
    const next = script.getByRole("button", { name: L("Next step", "الخطوة التالية") });
    await expect(page.locator("html")).toHaveAttribute("dir", L("ltr", "rtl"));
    const filter = page.getByRole("searchbox", { name: L("Filter players", "تصفية اللاعبين") });
    const connection = page.getByTestId("connection-status");
    await expect(connection).toHaveAttribute("data-status", "live");
    const refresh = page.getByRole("button", { name: L("Refresh", "تحديث"), exact: true });
    const refreshed = page.waitForResponse((r) => r.url().includes(`/api/games/${code}/admin`) && [200, 304].includes(r.status()));
    await refresh.click();
    await refreshed;
    const commit = log.getByRole("button", { name: L("Commit", "تثبيت"), exact: true });
    const playerRows = page.getByRole("region", { name: L("Players", "اللاعبون"), exact: true }).locator("li");
    for (const theme of ["dark", "light"] as const) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
      await expect(log).toBeVisible();
      for (const control of [day, next]) {
        await control.scrollIntoViewIfNeeded();
        await expect(control).toBeInViewport();
        const box = await control.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(await control.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await control.focus();
        await expect(control).toBeFocused();
      }
      await filter.fill("Ann");
      await expect(playerRows).toHaveCount(1);
      await filter.clear();
      await expect(playerRows).toHaveCount(names.length);
      await commit.scrollIntoViewIfNeeded();
      await expect(commit).toBeInViewport();
      expect((await commit.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await next.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/collapse-${locale}-${theme}.png` });
    }
    const fixture = await (await request.get(`/api/games/${code}/admin`, { headers })).json();
    for (const { slot, actorId } of fixture.night.slots as { slot: string; actorId: string }[]) {
      expect((await request.post(`/api/games/${code}/night/actions`, { headers, data: { slot, actorId, targetId: null } })).ok()).toBe(true);
    }
    await commit.click();
    await page.context().setOffline(true);
    await expect(connection).toHaveAttribute("data-status", "offline");
    await page.getByRole("button", { name: L("Confirm", "تأكيد"), exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: L("The game state may be out of date", "قد لا تكون حالة اللعبة محدّثة") })).toContainText(L("The game state may be out of date", "قد لا تكون حالة اللعبة محدّثة"));
    expect((await (await request.get(`/api/games/${code}/admin`, { headers })).json()).night.state).toBe("open");
    await page.context().setOffline(false);
    await refresh.click();
    await expect(connection).toHaveAttribute("data-status", "live");
    await commit.click();
    await page.getByRole("button", { name: L("Confirm", "تأكيد"), exact: true }).click();
    for (const name of [L("Show result", "إظهار النتيجة"), L("Undo commit", "تراجع عن التثبيت")]) {
      const control = log.getByRole("button", { name, exact: true });
      await control.scrollIntoViewIfNeeded();
      await expect(control).toBeInViewport();
      expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  });
}
