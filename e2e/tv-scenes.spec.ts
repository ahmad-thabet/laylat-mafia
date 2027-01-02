import { expect, test } from "@playwright/test";

// v0.24: TV scenes (night, dawn -> heartbeat -> result), the sound gate, mute/volume and the calm/fun style.
test("v0.24: TV scenes and sounds, style switch, and no night leak before the reveal", async ({ browser, page, request }) => {
  const created = await (await request.post("/api/games", { data: { storytellerName: "Host", locale: "en" } })).json();
  const code = created.code as string;
  const st = created.storytellerToken as string;
  // Keep the no-death fixture below Mafia parity regardless of the dealt roles.
  for (const name of ["Ann", "Ben", "Cat", "Dan", "Eve", "Fay"]) {
    await request.post(`/api/games/${code}/join`, { data: { name, locale: "en" } });
  }
  const admin = { headers: { Authorization: `Bearer ${st}` } };
  expect((await request.put(`/api/games/${code}/setup`, { ...admin, data: { mafiaCount: 1, boss: true, silent: false, specialMafia: false, cards: { detective: true, doctor: true, sniper: false, bomber: false } } })).status()).toBe(200);
  expect((await request.post(`/api/games/${code}/admin/start`, { ...admin, data: {} })).status()).toBe(200);

  // Storyteller page: the style switch lives in the TV screen panel.
  await page.addInitScript(([c, t]) => localStorage.setItem(`mafia:${c}:st`, t), [code, st]);
  await page.goto(`/en/g/${code}`);
  await page.getByTestId("screen-panel").locator("summary").click();
  const screenCode = (await page.getByTestId("screen-code").innerText()).trim();
  const stylePanel = page.getByTestId("screen-style");
  await expect(stylePanel.getByRole("button", { name: "Calm" })).toHaveAttribute("aria-pressed", "true");

  // The generated sound files are served by the app itself (strict CSP, nothing external).
  for (const f of ["heartbeat.wav", "calm/night.wav", "fun/reveal.wav"]) {
    const res = await request.get(`/sounds/${f}`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("audio");
  }

  // The TV page.
  const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const tv = await tvCtx.newPage();
  await tv.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    let blockFirst = true;
    HTMLMediaElement.prototype.play = function () {
      if (blockFirst) {
        blockFirst = false;
        sessionStorage.setItem("fixture:audio-attempted", "yes");
        return Promise.reject(new DOMException("Fixture: device blocked audio", "NotAllowedError"));
      }
      return play.call(this);
    };
  });
  await tv.goto(`/en/screen/${screenCode}`);
  await expect(tv.getByTestId("tv-alive").locator("li")).toHaveCount(6, { timeout: 15_000 });

  // Sound starts locked behind one tap, then mute and volume appear.
  const gate = tv.getByTestId("tv-sound-gate");
  await expect(gate).toBeVisible();
  expect(await tv.evaluate(() => sessionStorage.getItem("fixture:audio-attempted"))).toBeNull();
  await gate.click();
  await expect.poll(() => tv.evaluate(() => sessionStorage.getItem("fixture:audio-attempted"))).toBe("yes");
  await expect(gate).toBeVisible();
  await gate.click();
  await expect(gate).toBeHidden();
  const mute = tv.getByTestId("tv-mute");
  await expect(mute).toBeVisible();
  await expect(tv.getByTestId("tv-volume")).toBeVisible();
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "false");

  // The screen API is a fixed whitelist: no roles, no night actions, before or after the commit.
  const whitelist = ["alive", "end", "joinCode", "phase", "result", "round", "status", "style"];
  const screenJson = async () => (await (await tv.request.get(`/api/screen/${screenCode}`)).json()) as Record<string, unknown>;
  expect(Object.keys(await screenJson()).sort()).toEqual(whitelist);
  expect((await screenJson()).style).toBe("calm");

  // The storyteller switches the style; the TV picks it up.
  await stylePanel.getByRole("button", { name: "Over the top" }).click();
  await expect(async () => expect((await screenJson()).style).toBe("fun")).toPass({ timeout: 15_000 });
  await expect(stylePanel.getByRole("button", { name: "Over the top" })).toHaveAttribute("aria-pressed", "true");

  // Night scene when the storyteller switches to night. If the game starts at night, go to day first and
  // wait for the TV (3s poll) to see it, so the day -> night change is a real transition on the TV.
  if ((await screenJson()).phase === "night") {
    expect((await request.post(`/api/games/${code}/admin/phase`, { ...admin, data: { phase: "day" } })).status()).toBe(200);
    await expect(async () => expect((await screenJson()).phase).toBe("day")).toPass({ timeout: 15_000 });
    // Let the TV page's own 3s poll observe "day" before we switch back.
    await tv.waitForTimeout(4000);
    await expect(tv.getByTestId("tv-scene-night")).toBeHidden();
  }
  expect((await request.post(`/api/games/${code}/admin/phase`, { ...admin, data: { phase: "night" } })).status()).toBe(200);
  await expect(tv.getByTestId("tv-scene-night")).toBeVisible({ timeout: 20_000 });
  await expect(tv.getByTestId("tv-scene-night")).toBeHidden({ timeout: 20_000 });
  await tvCtx.setOffline(true);
  await expect(tv.getByTestId("connection-status")).toHaveAttribute("data-status", "offline");
  await tvCtx.setOffline(false);
  await expect(tv.getByTestId("connection-status")).toHaveAttribute("data-status", "live");

  // Commit a night where everyone skips: before the reveal the screen still shows nothing about it.
  const adminState = await (await request.get(`/api/games/${code}/admin`, admin)).json();
  for (const p of adminState.players as { id: string; duty: string | null; role: { key: string } }[]) {
    const slots: string[] = [];
    if (p.duty === "kill" || p.duty === "both") slots.push("kill");
    if (p.duty === "silence" || p.duty === "both") slots.push("silence");
    if (p.role.key === "doctor") slots.push("protect");
    if (p.role.key === "detective") slots.push("check");
    if (p.role.key === "sniper") slots.push("shoot");
    for (const slot of slots) {
      expect((await request.post(`/api/games/${code}/night/actions`, { ...admin, data: { slot, actorId: p.id, targetId: null } })).status()).toBe(200);
    }
  }
  expect((await request.post(`/api/games/${code}/night/commit`, { ...admin, data: {} })).status()).toBe(200);
  const committed = await screenJson();
  expect(Object.keys(committed).sort()).toEqual(whitelist);
  expect(committed.result).toBeNull();
  expect(committed.end).toBeNull();
  expect(JSON.stringify(committed)).not.toMatch(/deaths|silenced|role|saved|protect|detective/);

  // Reveal: dawn, then the heartbeat, then the result overlay (nobody died -> calm text).
  expect((await request.post(`/api/games/${code}/night/reveal`, { ...admin, data: {} })).status()).toBe(200);
  await expect(tv.getByTestId("tv-scene-dawn")).toBeVisible({ timeout: 20_000 });
  await expect(tv.getByTestId("tv-scene-heartbeat")).toBeVisible({ timeout: 10_000 });
  await expect(tv.getByTestId("tv-result")).toBeVisible({ timeout: 30_000 });
  await expect(tv.getByTestId("tv-result")).toContainText("Nobody died");
  await tv.screenshot({ path: "test-results/tv-v025-result.png" });
  await tv.evaluate(() => sessionStorage.removeItem("fixture:audio-attempted"));
  await tv.reload();
  await expect(tv.getByTestId("tv-result")).toContainText("Nobody died");
  await expect(tv.getByTestId("tv-scene-dawn")).toHaveCount(0);
  await expect(gate).toBeVisible();
  expect(await tv.evaluate(() => sessionStorage.getItem("fixture:audio-attempted"))).toBeNull();

  await tvCtx.close();
});
