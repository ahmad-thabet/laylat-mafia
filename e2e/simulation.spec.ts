import { expect, test, type Browser, type Page } from "@playwright/test";

// Multi-player simulation: one Storyteller and eight players, each in their own
// browser context (own localStorage, own phone-sized viewport). Plays a whole
// game through the UI: lobby, roles, deal, night script, silence, sniper, bomber, win.

const NAMES = ["Ann", "Ben", "Cy", "Dan", "Eve", "Fay", "Gus", "Hal"];

async function join(browser: Browser, url: string, name: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page.getByText("Waiting for the Storyteller to start...")).toBeVisible();
  return page;
}

test("8 players on separate sessions play a full game: silence, sniper, bomber, win", async ({ browser, page }) => {
  test.setTimeout(180_000);
  await page.goto("/en/create");
  await page.getByLabel("Your name (Storyteller)").fill("Host");
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page).toHaveURL(/\/en\/g\/[A-Z2-9]{4}$/);
  const url = page.url();

  const phones = new Map<string, Page>();
  for (const n of NAMES) phones.set(n, await join(browser, url, n));
  await expect(page.getByRole("list").first()).toContainText("Hal", { timeout: 15_000 });

  // Roles: suggested deck, 3 mafia (Boss, Silent mafia, one plain), Sniper and Suicide bomber
  await page.getByRole("button", { name: "Roles and deck" }).click();
  await page.getByRole("button", { name: "Suggest deck" }).click();
  await expect(page.getByRole("heading", { name: /Mafia section/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Special cards section/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Citizens section/ })).toBeVisible();
  await page.getByRole("group", { name: "Number of mafia" }).getByRole("button", { name: "More" }).click();
  await page.getByRole("checkbox", { name: /Silent mafia/ }).check();
  for (const e of [/🎯/, /💣/]) await page.getByRole("checkbox", { name: e }).check();
  await page.getByRole("button", { name: "Save roles" }).click();
  await expect(page.getByRole("button", { name: "Roles saved" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Start round" }).click();
  await expect(page.getByText("Round 1")).toBeVisible();

  // Every player sees a card, and nobody sees another role
  for (const n of NAMES) {
    const p = phones.get(n)!;
    const card = p.getByRole("button", { name: "Tap to reveal your role" });
    await expect(card).toBeVisible({ timeout: 15_000 });
    await card.click();
    await expect(p.locator(".card-inner")).toHaveAttribute("data-revealed", "true");
  }

  // Map names to roles from the Storyteller dashboard
  const rows = page.locator('section[aria-label="Players"] li');
  await expect(rows).toHaveCount(8);
  const roleOf = new Map<string, string>();
  for (const n of NAMES) {
    const t = await rows.filter({ hasText: n }).first().innerText();
    const e = ["👑", "🤐", "🎯", "💣", "🕵️", "🩺", "🔪"].find((x) => t.includes(x)) ?? "citizen";
    roleOf.set(n, e);
  }
  const by = (e: string) => NAMES.filter((n) => roleOf.get(n) === e);
  expect(by("👑")).toHaveLength(1);
  expect(by("🔪")).toHaveLength(1);
  expect(by("🤐")).toHaveLength(1);
  expect(by("🎯")).toHaveLength(1);
  expect(by("💣")).toHaveLength(1);
  const mafia1 = by("👑")[0];
  const mafia2 = by("🔪")[0];
  const silentM = by("🤐")[0];
  const sniper = by("🎯")[0];
  const bomber = by("💣")[0];
  const citizen = by("citizen")[0] ?? NAMES.find((n) => !["👑", "🔪", "🤐", "🎯", "💣", "🕵️", "🩺"].includes(roleOf.get(n)!))!;

  // Night script: mafia wake together, then the sniper
  await expect(page.getByText(/Mafia, wake up/)).toBeVisible();
  await expect(page.getByText("Sniper, wake up")).toBeVisible();

  // Night log: one entry per acting player, then commit
  const log = page.getByTestId("night-log");
  await expect(page.getByRole("button", { name: "Commit" })).toBeDisabled();
  await log.getByLabel(/^Kill /).selectOption("skip");
  await log.getByLabel(/^Silence /).selectOption({ label: citizen });
  await log.getByLabel(/^Protect /).selectOption("skip");
  await log.getByLabel(/^Shoot /).selectOption({ label: mafia1 });
  await log.getByLabel(/^Check /).selectOption({ label: mafia2 });
  await expect(page.getByRole("button", { name: "Commit" })).toBeEnabled();
  await page.getByRole("button", { name: "Commit" }).click();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByTestId("night-result")).toContainText("is silenced for the day");
  await expect(page.getByTestId("night-result")).toContainText(`${mafia1} was shot`);
  await expect(page.getByTestId("night-result")).toContainText("Mafia");
  await expect(phones.get(citizen)!.getByText("You are silenced this round")).toBeVisible({ timeout: 15_000 });
  await expect(phones.get(sniper)!.getByText("You are silenced this round")).toHaveCount(0);
  // The players learn nothing about the night result beyond their own card
  await expect(phones.get(sniper)!.getByText("checked")).toHaveCount(0);

  // Undo restores everyone, then commit again
  await page.getByRole("button", { name: "Undo commit" }).click();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(rows.filter({ hasText: mafia1 }).getByRole("switch")).toHaveAttribute("aria-checked", "true", { timeout: 15_000 });
  await page.getByRole("button", { name: "Commit" }).click();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(rows.filter({ hasText: mafia1 }).getByRole("switch")).toHaveAttribute("aria-checked", "false", { timeout: 15_000 });
  await expect(rows.filter({ hasText: sniper }).getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: /Sniper shoots/ })).toBeDisabled();
  await expect(phones.get(mafia1)!.getByText("You were eliminated")).toBeVisible({ timeout: 15_000 });
  // Succession: the plain mafia takes over the killing and sees the changed card
  await expect(phones.get(mafia2)!.getByText(/Your role changed/)).toBeVisible({ timeout: 15_000 });
  await expect(phones.get(mafia2)!.getByText("You do the killing for the Mafia.")).toBeVisible();

  // Day locks the result; the next night clears the silence
  await page.getByRole("button", { name: "Switch to day" }).click();
  await expect(page.getByRole("button", { name: "Switch to night" })).toBeVisible();
  await page.getByRole("button", { name: "Switch to night" }).click();
  await expect(phones.get(citizen)!.getByText("You are silenced this round")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId("night-log")).toContainText("Night log 2");

  // Bomber is voted out and takes the Silent mafia with him
  await rows.filter({ hasText: bomber }).getByRole("switch").click();
  const bd = page.getByRole("dialog", { name: "Bomber takes one player with him" });
  await bd.locator("select").selectOption({ label: silentM });
  await bd.getByRole("button", { name: "Confirm" }).click();
  await expect(rows.filter({ hasText: silentM }).getByRole("switch")).toHaveAttribute("aria-checked", "false", { timeout: 15_000 });
  await expect(phones.get(silentM)!.getByText("You were eliminated")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Citizens win")).toHaveCount(0);

  // Last Mafia voted out: everyone sees the Citizens win
  await rows.filter({ hasText: mafia2 }).getByRole("switch").click();
  await expect(page.getByText("Citizens win")).toBeVisible();
  for (const n of NAMES) await expect(phones.get(n)!.getByText("Citizens win")).toBeVisible({ timeout: 15_000 });

  // New round redeals everyone without rejoining
  await page.getByRole("button", { name: "New round" }).first().click();
  await expect(page.getByText("Round 2")).toBeVisible();
  for (const n of NAMES) await expect(phones.get(n)!.getByText("Round 2")).toBeVisible({ timeout: 15_000 });

  // Ann forgot her recovery code: the owner issues a new one, the old one stops working
  const ann = phones.get("Ann")!;
  await ann.goto("/en/profile");
  await expect(ann.getByRole("heading", { name: "My profile" })).toBeVisible();
  const oldCode = (await ann.locator("p.font-mono").innerText()).trim();
  await ann.getByRole("button", { name: "I saved it" }).click();

  const owner = await (await browser.newContext({ viewport: { width: 375, height: 760 } })).newPage();
  await owner.goto("/en/admin");
  await owner.getByLabel("Admin password").fill("e2e-admin-pw");
  await owner.getByRole("button", { name: "Sign in" }).click();
  await expect(owner.getByRole("heading", { name: "Players" })).toBeVisible();
  await owner.locator("li", { hasText: "Ann" }).first().getByRole("button", { name: "Open" }).click();
  await owner.getByRole("button", { name: "Issue new recovery code" }).click();
  await owner.getByRole("button", { name: "Confirm" }).click();
  const newCode = (await owner.getByTestId("new-recovery-code").innerText()).trim();
  expect(newCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  expect(newCode).not.toBe(oldCode);

  const fresh = await (await browser.newContext({ viewport: { width: 375, height: 760 } })).newPage();
  await fresh.goto("/en/profile");
  await fresh.getByPlaceholder("XXXX-XXXX-XXXX").fill(oldCode);
  await fresh.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(fresh.getByRole("alert")).toBeVisible();
  await fresh.getByPlaceholder("XXXX-XXXX-XXXX").fill(newCode);
  await fresh.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(fresh.getByText("History")).toBeVisible({ timeout: 10_000 });
});
