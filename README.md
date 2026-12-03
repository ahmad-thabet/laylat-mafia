# laylat-mafia (ليلة المافيا)

A mobile-first web app for running the party game **Mafia** in person. One person is the **Storyteller** (admin, not a player). Everyone else joins from their phone by QR code or a 4-character code and gets a secret role shown as a playing card. English (LTR) and Arabic (RTL), chosen per device.

- Next.js 15 (App Router, TypeScript strict), Tailwind CSS v4 with logical properties
- `next-intl` (`/en`, `/ar`), Drizzle ORM + Postgres (Neon), SWR polling, `zod`, `qrcode`
- No accounts, no WebSockets: tokens in `localStorage`, polling every 2.5 s with a version counter (unchanged polls return `304`)

## Setup

```bash
pnpm install
cp .env.example .env.local        # fill DATABASE_URL, CRON_SECRET
pnpm db:migrate                   # applies src/db/migrations to DATABASE_URL
pnpm dev
```

Local development without a database: set `DATABASE_URL=pglite:memory` (or `pglite:./.pglite/dev` to keep data). This runs an embedded Postgres and applies migrations on start. Tests and e2e use it.

### Environment variables

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon pooled connection string |
| `NEXT_PUBLIC_APP_URL` | Base URL for join links and QR codes. Falls back to `window.location.origin` |
| `CRON_SECRET` | Protects `/api/cron/cleanup` (Vercel Cron sends it as a Bearer token) |

### Scripts

`dev`, `build`, `start`, `typecheck`, `test` (Vitest), `test:e2e` (Playwright), `db:generate`, `db:migrate`, `db:studio`.

## Deploy (Vercel + Neon, free tiers)

1. Vercel: Add New > Project > import this repo. Pushes to `main` auto-deploy.
2. Vercel project > Storage > Create > Neon (free plan). Connect it to the project so `DATABASE_URL` is injected.
3. Add env var `CRON_SECRET` (any long random string). Optionally `NEXT_PUBLIC_APP_URL`.
4. Run `pnpm db:migrate` once with the production `DATABASE_URL`, and again after any schema change.
5. `vercel.json` registers a daily cron that deletes games idle for more than 24 hours.

## How the game works

Roles: Mafia, Citizen, Detective, Doctor, plus custom bilingual roles. Citizens win when no Mafia are alive; Mafia win when alive Mafia >= alive non-Mafia (checked after every alive/dead or kick change). The Storyteller resolves night and day by hand, the app tracks state, reads the night script and detects the win. Marking a player alive again after a win undoes it and resumes the round.

Secrecy: `/api/games/[code]/me` returns only the caller's own role. Only `/admin` returns every role. A test checks this.

## Decisions where the spec left room

- **Rate limiting**: fixed-window per-IP counters in Postgres (`rate_limits` table), no Redis. Create 20/min, join 60/min (phones at one party share a Wi-Fi IP), admin mutations 240/min.
- **Tests and local dev DB**: PGlite behind the same Drizzle schema. Production uses the Neon serverless `Pool` (supports transactions).
- **Citizen role is required** (it pads short decks), so it cannot be deleted.
- **Role changes**: structure (counts, add, delete, team, emoji) only between rounds. Names and descriptions stay editable during a round.
- **Win ends the round** (`phase = ended`) but the game stays `playing` until New round, End round or End game.
- **Kicked names stay reserved** in that game (the unique name index covers them).
- Suggest deck in the UI is computed client-side with the same `suggestDeck` function as the API, and applied with Save. `POST /admin/roles/suggest` applies it server-side.
- App icons are a simple generated spade on navy. Replace `public/icon.svg`, `icon-192.png`, `icon-512.png` any time.
- Emoji card art depends on the device's emoji font.

## Tests

- `pnpm test`: code generation, deck suggestion, dealing and shuffle distribution, win check cases, token hashing, and API tests covering the full lifecycle, duplicate names, 304s, kicks, custom roles, the cron route and the `/me` secrecy rule.
- `pnpm test:e2e`: Playwright at 375px. Create, three players join, deal, reveal, mark the Mafia dead, win on every screen, new round. Plus an Arabic RTL toggle check. Needs `npx playwright install chromium` once.

## License

MIT
