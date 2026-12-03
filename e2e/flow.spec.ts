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
  const mafiaRow = page.locator("li", { hasText: "🔪" });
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
