import { expect, test } from "@playwright/test";

for (const locale of ["en", "ar"] as const) {
  test(`v0.21 player voting in ${locale}: off by default, storyteller opens, player votes and changes, storyteller sees names and eliminates`, async ({ browser, page, request }) => {
    const rtl = locale === "ar";
    const L = (en: string, ar: string) => (rtl ? ar : en);
    const created = await (await request.post("/api/games", { data: { storytellerName: "Host", locale } })).json();
    const code = created.code as string;
    const st = created.storytellerToken as string;
    const names = ["Ann", "Ben", "Cat", "Dan"];
    const players: { id: string; token: string }[] = [];
    for (const name of names) {
      const j = await (await request.post(`/api/games/${code}/join`, { data: { name, locale } })).json();
      players.push({ id: j.playerId, token: j.playerToken });
    }

    await page.addInitScript(([c, t]) => localStorage.setItem(`mafia:${c}:st`, t), [code, st]);
    await page.goto(`/${locale}/g/${code}`);
    // Lobby: off by default, one switch turns it on.
    await page.getByTestId("voting-settings").locator("summary").click();
    const enable = page.getByTestId("voting-enable");
    await expect(enable).toHaveAttribute("aria-checked", "false");
    await enable.click();
    await expect(enable).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("voting-abstain")).toHaveAttribute("aria-checked", "false");

    expect((await request.post(`/api/games/${code}/admin/start`, { headers: { Authorization: `Bearer ${st}` }, data: {} })).status()).toBe(200);
    await page.reload();
    const panel = page.getByTestId("voting-panel");
    await panel.getByRole("button", { name: L("Start voting", "بدء التصويت") }).click();
    await expect(panel).toContainText(L("Open", "مفتوح"));

    // Player 1 votes for Ben, then changes to Cat.
    const ctx = await browser.newContext({ viewport: rtl ? { width: 360, height: 640 } : { width: 375, height: 760 }, hasTouch: true });
    const pl = await ctx.newPage();
    await pl.addInitScript(([c, t]) => localStorage.setItem(`mafia:${c}:player`, t), [code, players[0].token]);
    await pl.goto(`/${locale}/g/${code}`);
    const card = pl.getByTestId("vote-card");
    await expect(card).toBeVisible({ timeout: 15_000 });
    await card.getByRole("button", { name: /Ben/ }).click();
    await expect(card.getByRole("button", { name: /Ben/ })).toHaveAttribute("aria-pressed", "true");
    await card.getByRole("button", { name: /Cat/ }).click();
    const cat = card.getByRole("button", { name: /Cat/ });
    await cat.click();
    await expect(cat).toHaveAttribute("aria-pressed", "true");
    expect((await cat.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expect(card.getByRole("button", { name: /Ben/ })).toHaveAttribute("aria-pressed", "false");
    await expect(card.getByRole("button", { name: /Abstain|امتناع/ })).toHaveCount(0); // abstain is off
    expect(await pl.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await pl.screenshot({ path: `test-results/voting-player-${locale}.png` });

    // Storyteller sees the voter name under Cat, then closes and eliminates.
    await expect(panel).toContainText("Ann", { timeout: 15_000 });
    await expect(panel).toContainText(L("1 of 4 voted", "صوّت 1 من 4"));
    await page.screenshot({ path: `test-results/voting-storyteller-${locale}.png` });
    await panel.getByRole("button", { name: L("Close voting", "إغلاق التصويت") }).click();
    await expect(cat).toBeDisabled({ timeout: 15_000 });
    const late = await request.post(`/api/games/${code}/vote`, {
      headers: { Authorization: `Bearer ${players[0].token}` },
      data: { targetId: players[1].id },
    });
    expect(late.status()).toBe(409);
    await expect(panel).toContainText(L("1 of 4 voted", "صوّت 1 من 4"));
    await panel.getByRole("button", { name: L("Eliminate Cat", "إقصاء Cat") }).click();
    await expect(page.locator("li", { hasText: "Cat" }).getByRole("switch")).toHaveAttribute("aria-checked", "false", { timeout: 15_000 });
    await ctx.close();
  });
}
