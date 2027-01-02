import { expect, test, type Browser, type Page } from "@playwright/test";

async function newPlayer(browser: Browser, url: string, name: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page.getByText("Waiting for the Storyteller to start...")).toBeVisible();
  return page;
}

test("create, 3 players join, deal, reveal, mark dead, win, new round", async ({ browser, page }) => {
  // Storyteller creates a game
  await page.goto("/en/create");
  await page.getByLabel("Your name (Storyteller)").fill("Host");
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page).toHaveURL(/\/en\/g\/[A-Z2-9]{4}$/);
  const code = page.url().split("/").pop()!;

  // Players join via the QR/link URL
  const joinUrl = `/en/g/${code}`;
  const base = new URL(page.url()).origin;
  const players = [];
  for (const n of ["Ann", "Ben", "Cy"]) players.push(await newPlayer(browser, base + joinUrl, n));
  await expect(page.getByRole("list").first()).toContainText("Cy", { timeout: 10_000 });

  // Suggest deck and save
  await page.getByRole("button", { name: "Roles and deck" }).click();
  await page.getByRole("button", { name: "Suggest deck" }).click();
  await page.getByRole("button", { name: "Save roles" }).click();
  await expect(page.getByRole("button", { name: "Roles saved" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();

  // Start (3 players: confirm the warning)
  await page.getByRole("button", { name: "Start round" }).click();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("Round 1")).toBeVisible();

  // A player flips the card
  const card = players[0].getByRole("button", { name: "Tap to reveal your role" });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await card.click();
  await expect(players[0].locator(".card-inner")).toHaveAttribute("data-revealed", "true");

  // Storyteller kills the single mafia: citizens win everywhere
  const mafiaRow = page.locator("li", { hasText: "👑" });
  await mafiaRow.getByRole("switch").click();
  await expect(page.getByText("Citizens win")).toBeVisible();
  await expect(players[1].getByText("Citizens win")).toBeVisible({ timeout: 10_000 });

  // New round redeals without rejoining
  await page.getByRole("button", { name: "New round" }).first().click();
  await expect(page.getByText("Round 2")).toBeVisible();
  await expect(players[2].getByText("Round 2")).toBeVisible({ timeout: 10_000 });
  await expect(players[2].locator(".card-inner")).toHaveAttribute("data-revealed", "false");
});

test("Arabic page is RTL and the language toggle switches in place", async ({ page }) => {
  await page.goto("/ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await page.getByRole("button", { name: "اللغة" }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
});

test("root opens Arabic whatever the browser language, and the choice is remembered", async ({ browser }) => {
  const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 375, height: 760 } });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page).toHaveURL(/\/ar$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByRole("button", { name: "اللغة" }).click();
  await expect(page).toHaveURL(/\/en$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/en$/);
  await ctx.close();
});

test("Storyteller ends a game from the lobby and players see it ended", async ({ browser, page }) => {
  await page.goto("/en/create");
  await page.getByLabel("Your name (Storyteller)").fill("Host");
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page).toHaveURL(/\/en\/g\/[A-Z2-9]{4}$/);
  const url = page.url();
  const player = await newPlayer(browser, url, "Ann");
  await page.getByRole("button", { name: "End game" }).click();
  await expect(page.getByText("End and delete this game?")).toBeVisible();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("heading", { name: "Game over" })).toBeVisible();
  await expect(player.getByRole("heading", { name: "Game over" })).toBeVisible({ timeout: 10_000 });
});

test("profile is created on join, logs a won round, shows stats, restores by code, and the owner sees it in the admin panel", async ({ browser, page }) => {
  await page.goto("/en/create");
  await page.getByLabel("Your name (Storyteller)").fill("Host");
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page).toHaveURL(/\/en\/g\/[A-Z2-9]{4}$/);
  const url = page.url();
  const players = [];
  for (const n of ["Ann", "Ben", "Cy"]) players.push(await newPlayer(browser, url, n));
  await expect(page.getByRole("list").first()).toContainText("Cy", { timeout: 10_000 });
  await page.getByRole("button", { name: "Roles and deck" }).click();
  await page.getByRole("button", { name: "Suggest deck" }).click();
  await page.getByRole("button", { name: "Save roles" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Start round" }).click();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("Round 1")).toBeVisible();
  await page.locator("li", { hasText: "👑" }).getByRole("switch").click();
  await expect(page.getByText("Citizens win")).toBeVisible();

  // Ann opens her profile: one-time recovery code, one round logged
  const ann = players[0];
  await ann.goto("/en/profile");
  await expect(ann.getByRole("heading", { name: "My profile" })).toBeVisible();
  const code = (await ann.locator("p.font-mono").innerText()).trim();
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await ann.getByRole("button", { name: "I saved it" }).click();
  await expect(ann.getByText("Win rate")).toBeVisible();
  await expect(ann.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(ann.getByText(/Round 1, game/)).toBeVisible();
  await ann.reload();
  await expect(ann.locator("p.font-mono")).toHaveCount(0);

  // A new phone restores the profile with the code
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 } });
  const phone = await ctx.newPage();
  await phone.goto("/en/profile");
  await phone.getByPlaceholder("XXXX-XXXX-XXXX").fill(code);
  await phone.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(phone.getByText(/Round 1, game/)).toBeVisible();
  await ctx.close();

  // Owner admin panel
  await page.goto("/en/admin");
  await page.getByLabel("Admin password").fill("wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(/wrong password/i)).toBeVisible();
  await page.getByLabel("Admin password").fill("e2e-admin-pw");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.locator("nav button[aria-expanded]").click();
  await page.getByRole("button", { name: "Players" }).click();
  await expect(page.getByRole("heading", { name: "Players" })).toBeVisible();
  await expect(page.locator("li", { hasText: "Ann" }).first()).toBeVisible();
  await page.locator("li", { hasText: "Ann" }).first().getByRole("button", { name: "Open" }).click();
  await expect(page.getByText("Logged rounds")).toBeVisible();
});

test("v0.5: citizens are automatic and the bomber takes a player with him (EN, 375px)", async ({ browser, page }) => {
  await page.goto("/en/create");
  await page.getByLabel("Your name (Storyteller)").fill("Host");
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page).toHaveURL(/\/en\/g\/[A-Z2-9]{4}$/);
  const url = page.url();
  for (const n of ["Ann", "Ben", "Cy", "Dan"]) await newPlayer(browser, url, n);
  await expect(page.getByRole("list").first()).toContainText("Dan", { timeout: 10_000 });
  await page.getByRole("button", { name: "Roles and deck" }).click();
  await page.getByRole("button", { name: /Citizens section/ }).click();
  await expect(page.getByText(/Citizens \(automatic\)/).first()).toBeVisible();
  await expect(page.getByText("Citizen", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Suggest deck" }).click();
  await page.getByRole("button", { name: /Special cards section/ }).click();
  await page.getByRole("button", { name: /💣/ }).click();
  await page.getByRole("button", { name: "Save roles" }).click();
  await expect(page.getByRole("button", { name: "Roles saved" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Start round" }).click();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("Round 1")).toBeVisible();
  await page.locator("li", { hasText: "💣" }).getByRole("switch").click();
  await expect(page.getByRole("dialog", { name: "Bomber takes one player with him" })).toBeVisible();
  const dlg = page.getByRole("dialog", { name: "Bomber takes one player with him" });
  await dlg.locator("select").selectOption({ index: 2 });
  await dlg.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("switch", { name: /Eliminated/ })).toHaveCount(2, { timeout: 10_000 });
});

test("v0.5: Arabic Roles dialog shows automatic citizens (RTL, 375px)", async ({ page }) => {
  await page.goto("/ar/create");
  await page.getByLabel("اسمك (الراوي)").fill("Host");
  await page.getByRole("button", { name: "إنشاء اللعبة" }).click();
  await expect(page).toHaveURL(/\/ar\/g\/[A-Z2-9]{4}$/);
  await page.getByRole("button", { name: "الأدوار والبطاقات" }).click();
  await page.getByRole("button", { name: /قسم المواطنين/ }).click();
  await expect(page.getByText(/المواطنون \(تلقائي\)/).first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("v0.8: help page opens from home and shows its screenshots in both locales and themes", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mafia:theme", "dark"));
  const checkTheme = async (locale: "ar" | "en", toggle: RegExp) => {
    const alternates = page.locator(`img[src^="/help/${locale}/light/"]`);
    await expect(alternates).toHaveCount(3);
    for (const n of [5, 6, 12]) await page.locator(`#step-${n}-header`).click();
    for (const n of [5, 6, 12]) {
      await expect(page.locator(`img[src="/help/${locale}/${n}.png"]`)).toBeVisible();
      await expect(page.locator(`img[src="/help/${locale}/light/${n}.png"]`)).toBeHidden();
    }
    await page.getByRole("button", { name: toggle }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    for (const n of [5, 6, 12]) {
      const image = page.locator(`img[src="/help/${locale}/light/${n}.png"]`);
      await expect(page.locator(`img[src="/help/${locale}/${n}.png"]`)).toBeHidden();
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(300);
    }
  };
  await page.goto("/ar");
  await page.getByRole("link", { name: /دليل الاستخدام/ }).click();
  await expect(page).toHaveURL(/\/ar\/help$/);
  await expect(page.getByRole("heading", { name: "دليل الاستخدام", level: 1 })).toBeVisible();
  await expect(page.locator('img[src^="/help/ar/"]:not([src^="/help/ar/light/"])')).toHaveCount(12);
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(12);
  await page.locator("#step-1-header").click();
  const first = page.getByRole("img", { name: /البداية/ });
  await first.scrollIntoViewIfNeeded();
  await expect.poll(async () => first.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(300);
  await checkTheme("ar", /التبديل إلى المظهر الفاتح/);
  await page.goto("/en/help");
  await expect(page.getByRole("heading", { name: "User guide", level: 1 })).toBeVisible();
  const enImgs = page.locator('img[src^="/help/en/"]:not([src^="/help/en/light/"])');
  await expect(enImgs).toHaveCount(12);
  await page.locator("#step-1-header").click();
  const enFirst = enImgs.first();
  await enFirst.scrollIntoViewIfNeeded();
  await expect.poll(async () => enFirst.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(300);
  await checkTheme("en", /Switch to light theme/);
});

test("v0.10: Arabic roles dialog has the three sections and the mafia choices (RTL, 375px)", async ({ page }) => {
  await page.goto("/ar/create");
  await page.getByLabel("اسمك (الراوي)").fill("Host");
  await page.getByRole("button", { name: "إنشاء اللعبة" }).click();
  await expect(page).toHaveURL(/\/ar\/g\/[A-Z2-9]{4}$/);
  await page.getByRole("button", { name: "الأدوار والبطاقات" }).click();
  await expect(page.getByRole("heading", { name: /قسم المافيا/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /قسم البطاقات الخاصة/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /قسم المواطنين/ })).toBeVisible();
  await page.getByRole("button", { name: /قسم المافيا/ }).click();
  await expect(page.getByRole("checkbox", { name: /زعيم المافيا/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /مافيا الصمت/ })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /إضافة أنواع خاصة من المافيا/ })).toBeVisible();
  await page.getByRole("checkbox", { name: /مافيا الصمت/ }).check();
  await page.getByRole("button", { name: "حفظ الأدوار" }).click();
  await expect(page.getByRole("button", { name: "تم حفظ الأدوار" })).toBeVisible();
  // No horizontal overflow at phone width
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
});

test("v0.11: Arabic wake-order editor and night log (RTL, 375px)", async ({ browser, page }) => {
  test.setTimeout(120_000);
  await page.goto("/ar/create");
  await page.getByLabel("اسمك (الراوي)").fill("Host");
  await page.getByRole("button", { name: "إنشاء اللعبة" }).click();
  await expect(page).toHaveURL(/\/ar\/g\/[A-Z2-9]{4}$/);
  const url = page.url();
  for (const n of ["ليلى", "عمر", "سارة"]) {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 760 } });
    const p = await ctx.newPage();
    await p.goto(url);
    await p.getByLabel("اسمك").fill(n);
    await p.getByRole("button", { name: "انضمام", exact: true }).click();
  }
  await expect(page.getByRole("list").first()).toContainText("سارة", { timeout: 15_000 });
  // wake order: move the second group up, then merge it with the next
  await page.getByTestId("wake-order").locator("summary").click();
  const items = page.getByTestId("wake-order").locator("ol > li");
  const firstBefore = await items.first().innerText();
  await items.nth(1).getByRole("button", { name: "للأعلى" }).click();
  await expect.poll(async () => items.first().innerText()).not.toBe(firstBefore);
  await items.first().getByRole("button", { name: "تستيقظ مع التالي" }).click();
  await expect(items.first()).toContainText("+");
  await page.getByRole("button", { name: "ابدأ الجولة" }).click();
  const ok = page.getByRole("dialog").getByRole("button", { name: "تأكيد" });
  if (await ok.isVisible().catch(() => false)) await ok.click();
  await expect(page.getByTestId("night-log")).toBeVisible();
  await expect(page.getByRole("button", { name: "تثبيت" })).toBeDisabled();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("v0.12: TV screen at 1920x1080 opens with the screen code and shows only names (AR, RTL)", async ({ browser, page }) => {
  test.setTimeout(90_000);
  await page.goto("/ar/create");
  await page.getByLabel("اسمك (الراوي)").fill("Host");
  await page.getByRole("button", { name: "إنشاء اللعبة" }).click();
  await expect(page).toHaveURL(/\/ar\/g\/[A-Z2-9]{4}$/);
  const gameUrl = page.url();
  const long = "عبد الرحمن بن محمد الأنصاري الكبير";
  for (const n of [long, "ليلى", "عمر"]) {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 760 } });
    const p = await ctx.newPage();
    await p.goto(gameUrl);
    await p.getByLabel("اسمك").fill(n.slice(0, 24));
    await p.getByRole("button", { name: "انضمام", exact: true }).click();
  }
  await expect(page.getByRole("list").first()).toContainText("عمر", { timeout: 15_000 });
  await page.getByTestId("screen-panel").locator("summary").click();
  const code = (await page.getByTestId("screen-code").innerText()).trim();
  await expect(page.getByTestId("screen-panel").getByRole("link")).toHaveAttribute("href", new RegExp(`/ar/screen/${code}$`));
  const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const tv = await tvCtx.newPage();
  // the entry page opens the screen from the code
  await tv.goto("/ar/screen");
  const field = tv.getByLabel("رمز الشاشة");
  await expect(field).toHaveAttribute("inputmode", "numeric");
  expect(code).toMatch(/^[0-9]{10}$/);
  await field.fill(code.replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]));
  await tv.getByRole("button", { name: "فتح" }).click();
  await expect(tv).toHaveURL(new RegExp(`/ar/screen/${code}$`));
  await expect(tv.getByTestId("tv-alive").locator("li")).toHaveCount(3, { timeout: 15_000 });
  await expect(tv.locator("html")).toHaveAttribute("dir", "rtl");
  // v0.27: until the game starts the TV shows a QR and the join code, so people scan from across the room.
  const joinCard = tv.getByTestId("tv-join");
  await expect(joinCard).toBeVisible();
  const gameCode = new URL(gameUrl).pathname.split("/").pop()!;
  await expect(joinCard).toContainText(gameCode);
  await expect(joinCard.locator("svg")).toHaveCount(1);
  // no horizontal overflow, long names stay inside their tiles
  const over = await tv.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(over).toBe(false);
  await tv.screenshot({ path: "test-results/tv-ar-lobby-1920.png" });
  // regenerate: the old code stops working
  await page.getByRole("button", { name: "رمز شاشة جديد" }).click();
  await page.getByRole("button", { name: "تأكيد" }).click();
  await expect(page.getByTestId("screen-code")).not.toHaveText(code, { timeout: 15_000 });
  await expect(tv.getByRole("alert")).toBeVisible({ timeout: 15_000 });
  const res = await tv.request.get(`/api/screen/${code}`);
  expect(res.status()).toBe(404);
});

test("v0.13: roles sections are collapsed by default, chips hide card sections, identity chip (EN, 375px)", async ({ page }) => {
  await page.goto("/en/create");
  await page.getByLabel("Your name (Storyteller)").fill("Host");
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page).toHaveURL(/\/en\/g\/[A-Z2-9]{4}$/);
  await page.getByRole("button", { name: "Roles and deck" }).click();
  // Collapsed by default: the boss toggle is not visible yet.
  const mafiaBtn = page.getByRole("button", { name: /Mafia section/ });
  await expect(mafiaBtn).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("checkbox", { name: /Mafia Boss/ })).toBeHidden();
  // Keyboard: Enter toggles the section.
  await mafiaBtn.focus();
  await page.keyboard.press("Enter");
  await expect(mafiaBtn).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("checkbox", { name: /Mafia Boss/ })).toBeChecked();
  // Chips: doctor section hides when its chip is off and comes back with its values.
  await page.getByRole("button", { name: /Special cards section/ }).click();
  const detectiveChip = page.locator("#roles-special-panel button", { hasText: "Detective" }).first();
  await expect(detectiveChip).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#roles-special-panel li", { hasText: "Detective" })).toHaveCount(1);
  await detectiveChip.click();
  await expect(detectiveChip).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#roles-special-panel li", { hasText: "Detective" })).toHaveCount(0);
  await detectiveChip.click();
  await expect(page.locator("#roles-special-panel li", { hasText: "Detective" })).toHaveCount(1);
  // No horizontal overflow at phone width.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
});

test("v0.13: identity chip greets a signed-in player and signs out (AR, 375px)", async ({ page }) => {
  await page.goto("/ar");
  // Create a profile through the API and plant its token.
  const res = await page.request.post("/api/profile", { data: { name: "أحمد التجريبي الطويل" } });
  if (!res.ok()) throw new Error(`profile create failed: ${res.status()} ${await res.text()}`);
  expect(res.ok()).toBeTruthy();
  const { profileToken } = await res.json();
  await page.evaluate((tk) => localStorage.setItem("mafia:profile", tk), profileToken);
  await page.reload();
  const chip = page.getByRole("button", { name: /مرحباً، أحمد/ });
  await expect(chip).toBeVisible();
  await chip.click();
  await page.getByRole("menuitem", { name: "تسجيل الخروج" }).click();
  await expect(page.getByRole("link", { name: /سجّل الدخول أو اختر ملفاً/ })).toBeVisible();
});
