# laylat-mafia (ليلة المافيا)

[English](README.md) | [العربية](README.ar.md)

[![CI](https://github.com/ahmad-thabet/laylat-mafia/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmad-thabet/laylat-mafia/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ahmad-thabet/laylat-mafia?label=release)](https://github.com/ahmad-thabet/laylat-mafia/releases/latest)
[![License: MIT](https://img.shields.io/github/license/ahmad-thabet/laylat-mafia)](LICENSE)

A mobile-first web app for running the party game **Mafia** in person. One person is the **Storyteller** (admin, not a player). Everyone else joins from their phone by QR code or a 4-character code and gets a secret role shown as a playing card. Arabic (RTL, the default) and English (LTR). The root path opens Arabic whatever the browser language; the language toggle switches and the choice is remembered per device. Light and dark theme, following the phone by default.

- Next.js 15 (App Router, TypeScript strict), Tailwind CSS v4 with logical properties
- `next-intl` (`/en`, `/ar`), Drizzle ORM + Postgres (Neon), SWR polling, `zod`, `qrcode`
- No accounts, no WebSockets: tokens in `localStorage`, polling every 2.5 s with a version counter (unchanged polls return `304`)

## Screenshots

Mobile first, shown at 375px. Light and dark themes, English and Arabic.

| Home (Arabic, dark) | Lobby with QR (Arabic) | Storyteller script (Arabic) | Role card (Arabic) |
| --- | --- | --- | --- |
| <img src="docs/screenshots/home-ar-dark.png" width="180" alt="Home, Arabic, dark"> | <img src="docs/screenshots/lobby-ar-dark.png" width="180" alt="Lobby with QR code, Arabic"> | <img src="docs/screenshots/storyteller-ar-dark.png" width="180" alt="Storyteller script, Arabic"> | <img src="docs/screenshots/card-ar-dark.png" width="180" alt="Role card, Arabic"> |

| Home (English, light) | Roles and deck | Storyteller (light) | Role card (English) |
| --- | --- | --- | --- |
| <img src="docs/screenshots/home-en-light.png" width="180" alt="Home, English, light"> | <img src="docs/screenshots/roles-en-dark.png" width="180" alt="Roles and deck"> | <img src="docs/screenshots/storyteller-en-light.png" width="180" alt="Storyteller, light"> | <img src="docs/screenshots/card-en-dark.png" width="180" alt="Role card, English"> |

Regenerate them with `ADMIN_PASSWORD=demo-pass node scripts/screenshots.mjs http://localhost:3100` while the app runs with the same `ADMIN_PASSWORD` and `DATABASE_URL=pglite:memory` (see the script header). It uses dummy players only.

## Profiles, stats and admin panel

- **Profile**: on first join a phone gets an anonymous profile (name, emoji avatar). Joining has a "Save my results to a profile" checkbox (on by default). Open **My profile** from the home page to see rounds, wins, win rate, results by role and team, and history, to change name and avatar, or to delete everything.
- **Recovery code**: shown once when the profile is created (`XXXX-XXXX-XXXX`). Enter it on **My profile** on a new phone to restore. Making a new code invalidates the old one. Only a hash is stored.
- **Logs and stats**: each finished round (won, not aborted) is logged per profile with game code, role, team, won and survived. Logs are kept separately from games, so a player's history stays even if a game is removed. A correction that undoes a win removes the log.
- **Admin panel** (`/ar/admin`, `/en/admin`): protected by the `ADMIN_PASSWORD` environment variable (set it in Vercel > Project > Settings > Environment Variables, then redeploy). Overview, players, games, logs per player, delete a player or a game. Sign-in sets a signed HttpOnly cookie for 12 hours and is rate limited. No password in chat or in the repo.
- **Forgotten recovery code**: codes are stored hashed and cannot be read back, so in the admin panel open the player and press "Issue new recovery code". It asks to confirm, replaces the old code, and shows the new one once. The server logs one audit line (profile id prefix and time, no name, no code).
- **Privacy**: no email, phone number or IP is stored. A profile holds a name, an avatar and the round logs above, and no other player's name. Nothing is deleted automatically: games and profiles are kept until the owner removes a game or a player deletes their own profile.
- After deploying this version run `pnpm db:migrate` once against the production database (adds `profiles`, `profile_tokens`, `profile_logs` and `players.profile_id`).

| Profile | Recovery code | Profile (Arabic) | Admin panel |
| --- | --- | --- | --- |
| <img src="docs/screenshots/profile-en-dark.png" width="180" alt="Profile"> | <img src="docs/screenshots/profile-recovery-en-dark.png" width="180" alt="Recovery code"> | <img src="docs/screenshots/profile-ar-dark.png" width="180" alt="Profile, Arabic"> | <img src="docs/screenshots/admin-en-dark.png" width="180" alt="Admin panel"> |

## Features

- Storyteller creates a game, players join by QR code or 4-character code and see a secret role card.
- Night order and log (v0.11): a wake-order editor with groups (roles in one group wake together), one log entry per acting player, then **Commit**. The engine resolves the night and only the Storyteller sees the result. Undo until the result is shown.
- **TV screen** (v0.12): a public page for a TV, with its own screen code. Until the game starts it shows a large QR code and the join code; then it shows the alive players, a full-screen night result after you press **Show result**, and at the end the winner with every role. See "TV screen" below.
- Player voting (v0.21): an optional add-on the Storyteller switches on per game (off by default, also switchable mid-game). Alive players vote from their phones and can change their vote until voting closes; they see counts only. The Storyteller sees who voted for whom and eliminates the leader with one tap. A tie eliminates nobody. Abstaining is a separate per-game switch.
- Storyteller screen (v0.20, v0.22): players list right after the script with name search and All / Alive / Eliminated filters (over 8 players), step progress with a pinned Next step button, and collapsible night log, script, removal log and lobby QR. The day / night button stays visible when the script is folded.
- What's new page (v0.23): short, expandable release notes in Arabic and English, linked from the home page.
- Verified members (v0.18) and security hardening (v0.18.2 to v0.18.6: strict CSP and headers, safe CSV export, rate-limited code probing, pinned CI actions).
- Accessibility (v0.19): WCAG AA contrast checks, labelled controls, focus-trapped dialog, 44px touch targets, reduced motion.
- Profile emoji (v0.14): pick from about 100 curated emoji in four groups or type any single emoji (skin tones, flags and family sequences count as one). Invalid input shows an inline error; the API answers `INVALID_EMOJI`. Old profiles are never changed.
- Remove a player (v0.14): the Storyteller picks a reason (cheating, revealed own card, revealed another player's identity, talking or signaling at night, peeking, leaving or disconnecting, disruptive, or other with a note) and confirms. The player is out like any removal (win check and duty succession run), the removal is listed on the Storyteller screen with round and time, and the owner admin shows counts by reason. A removal is not part of a night commit, so Undo does not bring the player back. Removals are deleted with their game.
- Report builder (v0.17): admin Reports section with three steps (subject: players, games or a date range up to 366 days; sections and metrics; preview). `POST /api/owner/reports/run` validates the spec strictly (unknown section or metric is a 400; limits 20 players, 50 games, 366 days; a 10-second budget answers `NARROW_SELECTION`). Specs can be saved as templates (`/api/owner/reports/templates`, spec only, never results; migration 0008 adds one table, rollback is dropping it). CSV download is UTF-8 with a BOM so Arabic opens in Excel; the print stylesheet prints only the report and works in both directions. No server-side PDF.
- Reports (v0.16): the owner admin has a per-player report (games played, win rate, wins by team and role, role frequency, survival, trend per week or month, low-sample marker under 5 games) and a per-game report (roles dealt, night timeline, outcome, duration, players, removals; "No night log recorded" on games without one). A game here means one finished, logged round; abandoned rounds are never logged and never count. The durable profile log is the source for player reports, so they survive a game being deleted by hand: average night of death and Storyteller count show a dash because that data is not kept. Migration 0007 is additive (nullable name and emoji snapshot on game players, backfilled in batches, plus two indexes); rollback is dropping those columns and indexes.
- Admin shell (v0.15): the owner admin is now a real panel. Desktop has a side menu (Overview, Players, Games), tablets an icon rail, phones a collapsible menu. Games and players lists have search, games have a status filter, tables have sticky headers and turn into cards on phones, and the profile detail opens in a side panel. Admin text is fully bilingual, uses Latin digits in Arabic, puts game codes in left-to-right isolates, and formats dates and numbers with the shared helpers.
- Roles screen (v0.13): the three sections are collapsible (closed by default, with a one-line summary in each header and a summary bar on top). Special cards are toggle chips; a card's settings show only while its chip is on and are kept when it is off. The Rules block holds the doctor-blocks-sniper option. The home page shows an identity chip ("Hi, name" with a menu: My profile, Sign out) or "Sign in or pick a profile".
- Roles in three sections: **Mafia** (number of mafia, Boss who kills, Silent mafia who silences, plain mafia who take over, optional special mafia types), **Special cards** (Detective, Doctor, Sniper, Suicide bomber, plus custom bilingual cards, each in or out) and **Citizens** (automatic, everyone left). Save and load a preset on the device.
- Night script, alive/dead tracking, automatic win detection, new round without rejoining.
- The Storyteller can end and delete a game from the lobby (for example one created by mistake).
- Anonymous player profiles with stats, a recovery code, and an owner admin panel (see above).
- Arabic default, English, light and dark theme. Version and GitHub link in the footer.

## Help page

`/ar/help` and `/en/help` (linked from the home page) explain every non-admin action in 12 steps. Arabic and English have annotated 375px screenshots in `public/help/ar/` and `public/help/en/`; regenerate with `node scripts/help-screenshots.mjs http://localhost:3100 ar|en` against a running local app.

## Setup

```bash
pnpm install
cp .env.example .env.local        # fill DATABASE_URL
pnpm db:migrate                   # applies src/db/migrations to DATABASE_URL
pnpm dev
```

Local development without a database: set `DATABASE_URL=pglite:memory` (or `pglite:./.pglite/dev` to keep data). This runs an embedded Postgres and applies migrations on start. Tests and e2e use it.

### Environment variables

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon pooled connection string |
| `NEXT_PUBLIC_APP_URL` | Base URL for join links and QR codes. Falls back to `window.location.origin` |
| `ADMIN_PASSWORD` | Turns on the owner admin panel at `/en/admin` or `/ar/admin`. Unset means the panel is off |
| `ADMIN_SESSION_SECRET` | Optional: signs the admin session cookie instead of `ADMIN_PASSWORD`. Setting or changing it invalidates active admin sessions |

### Scripts

`dev`, `build`, `start`, `typecheck`, `test` (Vitest), `test:e2e` (Playwright), `db:generate`, `db:migrate`, `db:studio`.

## Deploy (Vercel + Neon, free tiers)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/ahmad-thabet/laylat-mafia)

1. Vercel: Add New > Project > import this repo. Pushes to `main` auto-deploy.
2. Vercel project > Storage > Create > Neon (free plan). Connect it to the project so `DATABASE_URL` is injected.
3. Optionally add `NEXT_PUBLIC_APP_URL` for join links and QR codes.
4. Run `pnpm db:migrate` once with the production `DATABASE_URL`, and again after any schema change.
5. No cleanup job runs. Games and profiles are kept; the owner can delete a single game or player from the admin panel.

## How the game works

Roles come in three sections (Mafia, Special cards, Citizens). All mafia types count as Mafia. Duties: the Boss does the killing, the Silent mafia does the silencing. Without a Boss a random mafia member kills. A lone mafia member holds every duty that is switched on. When a duty holder is out (vote, night kill, sniper, bomber or kick) a random alive plain or special mafia takes the duty, and his phone card changes at once with a banner. If none is left the duty is lost. The Silent mafia silences one player per round (cleared at night). The Sniper has a configurable number of shots per game: a hit on Mafia keeps him in, any other hit eliminates him too. When the Storyteller marks a Suicide bomber eliminated, the app asks who he takes with him. Citizens win when no Mafia are alive; Mafia win when alive Mafia >= alive non-Mafia (checked after every alive/dead or kick change). Night: the Storyteller logs one entry per acting player (a lone mafia member can both kill and silence) and presses Commit. Effect order: 1 protect, 2 kill (blocked if the target is protected), 3 silence, 4 sniper shot, 5 detective check. All night actions are simultaneous, so an actor who dies in the same commit still counts. Two kills on one target are one death. The Doctor may protect himself or a silenced player, but not the same player two nights in a row (the Storyteller can override). The Sniper hits a protected target unless the per-game option "doctor protects from the sniper" is on; a hit on a non-mafia player kills the target and the sniper. The detective result, saves and the log are shown to the Storyteller only. Silence applies to the next day. Undo restores the state before the commit, until **Show result** (or switching to day, which also announces and locks the night). Custom mafia roles have no engine power: their text is for the players and the Storyteller. Day (vote, bomber) is still resolved by hand. The app tracks state, reads the script and detects the win. Marking a player alive again after a win undoes it and resumes the round.

Secrecy: `/api/games/[code]/me` returns only the caller's own role. Only `/admin` returns every role. A test checks this.

## Decisions where the spec left room

- **Rate limiting**: fixed-window per-IP counters in Postgres (`rate_limits` table), no Redis. Create 20/min, join 60/min (phones at one party share a Wi-Fi IP), admin mutations 240/min.
- **Tests and local dev DB**: PGlite behind the same Drizzle schema. Production uses the Neon serverless `Pool` (supports transactions).
- **Citizens are automatic**: the Citizen role cannot be deleted or counted, it fills every seat that has no special card.
- **Sniper miss**: the target is eliminated and so is the Sniper (assumption, easy to change).
- **Wake groups**: all mafia wake together in one group ("mafia"); every other night role is its own group by default. Groups can be merged and reordered at any time. Dead or absent roles are skipped and a group with nobody alive is hidden. The successor of a duty is random among alive plain or special mafia, and prefers one with no duty.
- **Mafia section**: the mafia number includes Boss, Silent mafia and special mafia; the rest are plain mafia. A mafia number too small for the chosen types is rejected.
- **Doctor protects from the Sniper** is a per-game option (default off). It only affects the sniper: the doctor always protects against the mafia kill.
- **Role changes**: structure (counts, add, delete, team, emoji) only between rounds. Names and descriptions stay editable during a round.
- **Win ends the round** (`phase = ended`) but the game stays `playing` until New round, End round or End game.
- **Kicked names stay reserved** in that game (the unique name index covers them).
- Suggest deck in the UI is computed client-side with the same `suggestDeck` function as the API, and applied with Save. `POST /admin/roles/suggest` applies it server-side.
- App icons are a simple generated spade on navy. Replace `public/icon.svg`, `icon-192.png`, `icon-512.png` any time.
- Emoji card art depends on the device's emoji font.

## TV screen

Open **TV screen** on the Storyteller phone. It shows a ten-digit screen code, a QR code and a link. On the TV open `/ar/screen` or `/en/screen`, type the code, or just scan the QR. Existing six-character codes still work: choose the older-code entry option if typing one.

- **Before the start** (v0.27): the lobby shows a large QR code for the join link and the 4-character join code, so players scan from across the room instead of typing. Both come from the public screen payload (`joinCode`) and both disappear the moment the round starts.
- **Shows**: the round number and the names of the alive players, refreshed about every 3 seconds. After **Show result** it plays a short dawn-and-heartbeat scene with sound, then shows who is out and who is silenced as a full-screen message for a few seconds. When the Storyteller switches to night the screen dims into a night scene, and when a side wins it shows the winner and everyone's role under confetti and a fanfare. The Storyteller picks a calm or an over-the-top style per game. Sound starts after one tap on the TV (a browser rule), with mute and volume in the corner. The sounds are tiny files generated by `scripts/generate-sounds.mjs` and served by the app itself, so nothing external is loaded and no license is needed. Reduced-motion devices get simple fades.
- **Reconnect**: reopen the same link in the same browser to keep a player seat. The Storyteller can check the last update and tap **Refresh** before committing again. On the TV, a refresh restores the public view silently; tap to enable sound again if prompted.
- **Never shows**: roles before the end, the night log, saves, who the doctor protected, the detective answer, or a win before the Storyteller presses Show result. Until then the alive list is the list from before the commit.
- **Privacy**: the screen page and its API (`GET /api/screen/CODE`) return a fixed whitelist of fields. A wrong code and an ended game give the same 404. No IP, email or phone is stored. The code keeps working until a new one is generated. **New screen code** makes the old one stop working. Several screens can be open at once.
- **Load**: polls use an ETag on a version counter (304 when nothing changed) and `s-maxage=2`, so the Vercel CDN absorbs most polls. A per-code limiter runs in memory as a best effort. No SSE, to stay on the free tier.

## Mobile app

The [Expo app](mobile/README.md) uses the same game server and has its own `mobile-v` releases. Android and iPhone signing differ; see the [install steps](mobile/SIGNING.md). TV mode stays in the browser.

## Tests and CI

[GitHub Actions](.github/workflows/ci.yml) runs when a release branch is merged into `main` (and on pull requests into `main`): typecheck, unit and API tests, then the build and the full game scenarios in a real browser. Actions are free for this public repository.

- `pnpm test:sim`: multiplayer simulation. Eight players in separate browser sessions, the Storyteller and a TV (own 1920x1080 context) play a whole game (deal, night log, commit, undo, show result, succession, bomber, win, new round). The TV must show only names until the result, then the result, then the end screen. It runs in CI on every PR and push to main.
- `pnpm test` also covers the screen API (whitelist and secrecy of pending, uncommitted and unrevealed data, win hidden until the reveal, identical 404s, ETag/304, regenerate, permissions) and a docs check that the help steps match the screenshots. It also covers the night engine (`resolveNight`, 26 cases for every effect rule with the doctor-blocks-sniper option off and on), wake groups, the night log API (log, edit, delete, commit, double commit, undo, locking, permissions, doctor repeat) and a secrecy test that player payloads carry no night data.
- `pnpm test`: full game scenarios over the API (three rounds, both wins, kicks, restart, ending a game from the lobby), code generation, deck suggestion, dealing and shuffle distribution, win check cases, token hashing, and API tests covering the full lifecycle, duplicate names, 304s, kicks, custom roles, retention and the `/me` secrecy rule.
- `pnpm test:e2e`: Playwright at 375px. Create, three players join, deal, reveal, mark the Mafia dead, win on every screen, new round. Plus checks that Arabic opens by default, the language choice is remembered, and a game can be ended from the lobby. Needs `npx playwright install chromium` once.

## Release notes

The app has a **What's new** page (`/en/releases`, `/ar/releases`, linked from the home page) with a short note for every release from v0.13.0. The newest is open, the others are collapsed. The text lives in `src/messages/*.json` under `releases`; add an entry there with each version (a test keeps English, Arabic and `package.json` in step). Full notes for every version are on the [Releases page](https://github.com/ahmad-thabet/laylat-mafia/releases).

- v0.17.0: help steps are collapsible and numbered once, a TV screen button on the home page, and the theme now persists when switching language.
- v0.18.0: admins can verify members (a small verified sign shows next to their name); a signed-in creator's storyteller name comes from their profile.
- v0.18.1: mafia duties always keep a living holder: when the Boss or Silent mafia is out the duty passes to a plain mafia, then a special mafia, then the other of Boss and Silent mafia.
- v0.18.2: security fixes: no known dependency vulnerabilities, CSV exports are safe against spreadsheet formula injection, the site sends strict security headers, and probing game codes is rate limited.
- v0.18.3: security hardening: CI runs with a read-only token.
- v0.18.4: security hardening: CI actions are pinned to exact commits and kept updated by Dependabot.
- v0.18.5: security hardening: the admin session cookie can be signed with a dedicated `ADMIN_SESSION_SECRET` instead of the admin password.
- v0.18.6: Dependabot is limited to one open pull request at a time.
- v0.19.0: accessibility and touch: WCAG-checked theme contrast in dark and light, role-card text auto-darkened to stay readable, labeled controls, a focus-trapped confirmation dialog, eliminated players marked in text on the TV screen, 44px+ touch targets, and full prefers-reduced-motion support.
- v0.20.0: storyteller screen navigation: the players list sits right after the script with name search and alive/eliminated filters, the script stepper shows step progress with a pinned Next-step button, the removal log and lobby QR code collapse into summaries, and Start Round stays pinned in thumb reach.
- v0.21.0: optional player voting: the storyteller switches it on per game (off by default), alive players vote from their own phones and can change their vote until voting closes, the storyteller sees who voted for whom and eliminates the leader with one tap. Ties eliminate nobody, and abstaining is a per-game option.
- v0.22.0: the storyteller's night log and script now collapse, and the switch to day or night stays visible when the script is collapsed.
- v0.23.0: a What's new page on the home page with short, expandable release notes (latest open) in Arabic and English, an updated user guide (voting, collapsible night log and script, player search) and a refreshed README.
- v0.23.1: the README screenshot script works again with the current screens (collapsed roles sections, the admin shell, the profile page), and all README screenshots were regenerated.
- v0.24.0: TV scenes and sounds: a night scene when the Storyteller switches to night, a dawn-and-heartbeat sequence before the night result (a chime when nobody died), and confetti with a fanfare for the winner. The Storyteller picks a calm or an over-the-top style. One tap turns the sound on; mute and volume sit in the corner. Sounds are generated by `scripts/generate-sounds.mjs` and served by the app (no external files, no licensing). The screen API also reports the phase and style now, and tests pin its field whitelist so nothing about roles or the night leaks before the reveal.
- v0.24.1: [Party rehearsal checklist](docs/rehearsal.md), with more tests for reconnects, repeat actions, TV visibility and small screens. Game rules are unchanged.
- v0.25.0: connection status on phones and TV, manual storyteller refresh and stale-commit protection, quiet TV refresh and sound retries, numeric TV codes, bilingual guides, and a 20-player browser check.
- v0.27.0: the TV lobby shows a large QR code and the join code until the game starts, so players scan from across the room instead of typing. Both disappear when the round starts.
- v0.26.0: nothing is deleted automatically any more. The daily cleanup job is gone, so games (lobby, playing, ended or abandoned) and player profiles stay until the owner removes a game or a player deletes their profile. Privacy text, guides and env docs updated; storage now grows without an automatic limit.

## License

MIT
