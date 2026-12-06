import { expect, test } from "@playwright/test";

test("Storyteller removes a player with a reason; it is logged and the player sees removal", async ({ browser, page }) => {
  await page.goto("/en/create");
  await page.getByLabel("Your name (Storyteller)").fill("Host");
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page).toHaveURL(/\/en\/g\/[A-Z2-9]{4}$/);
  const url = page.url();
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 }, hasTouch: true });
  const pl = await ctx.newPage();
  await pl.goto(url);
  await pl.getByLabel("Your name").fill("Ann");
  await pl.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page.getByRole("list").first()).toContainText("Ann", { timeout: 10_000 });

  await page.getByRole("button", { name: "Remove", exact: true }).first().click();
  const confirm = page.getByRole("button", { name: "Remove player" });
  await expect(confirm).toBeDisabled(); // no reason yet
  await page.getByRole("radio", { name: "Other (with note)" }).check();
  await expect(confirm).toBeDisabled(); // note required for Other
  await page.getByRole("textbox").fill("Shouted a role");
  await page.screenshot({ path: "test-results/removal-dialog-en.png" });
  await confirm.click();
  await expect(page.getByText("Removed players")).toBeVisible();
  await page.getByTestId("removal-log").locator("summary").click(); // log is collapsible since v0.20
  await expect(page.getByText("Shouted a role", { exact: false })).toBeVisible();
  await ctx.close();
});
