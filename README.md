# UBC Access Map

An independent campus map for finding washrooms at UBC Vancouver.

Use it when you need a place nearby, then check the access facts before you go: step-free entry, accessible stalls, grab bars, all-gender or private rooms, and similar details. Community ranks (S–D) are separate from those facts. A popular washroom is not automatically an accessible one.

This is a student project. It is not affiliated with the University of British Columbia.

**Live:** [ubcaccessmap.xyz](https://www.ubcaccessmap.xyz)

## Features

- **Campus map.** Every student-accessible UBC Vancouver building is drawn from UBC's open building footprints. Buildings with washroom data carry a coloured rank badge and outline. Select a building to see its washrooms.
- **Access facts.** Each washroom records step-free building access, accessible stall, grab bars, transfer space, accessible sink, automatic door, changing table, and elevator access. A fact is `yes`, `no`, or `unknown`, and stays `unknown` until someone confirms it.
- **Search and filters.** Search by building, and filter by access facts and by room type (men's, women's, all-gender, private).
- **Community ranks.** Signed-in users rate cleanliness, privacy, availability, and overall experience. Ratings are combined into an S–D rank. Ranks never change the access facts.
- **Reports and moderation.** Users can flag wrong or outdated information. Admins review reports at `/moderate`.
- **UBC-only sign-in.** Passwordless magic links, restricted to `@student.ubc.ca` and `@ubc.ca` addresses.

### How ranks are calculated

Each vote's weighted score is 40% overall, 25% cleanliness, 20% privacy, and 15% availability. The per-washroom score is a Bayesian average that starts at a prior of 3.0, weighted as if it were 8 votes. A washroom with two glowing reviews can't outrank one with forty solid ones. The thresholds are S ≥ 4.4, A ≥ 3.9, B ≥ 3.3, C ≥ 2.6, and D below that. Rank badges always show the letter, so the colour is never the only cue.

The logic lives in [`packages/shared/src/ranking.ts`](packages/shared/src/ranking.ts) and is shared by the API and the web app.

## Tech stack

| Layer | Tools |
|---|---|
| Web | React 19, Vite, MapLibre GL over OpenFreeMap vector tiles, TanStack Query, React Router, Tailwind CSS |
| API | Express 5, Prisma, Zod, Resend (or SMTP through Nodemailer) |
| Database | PostgreSQL (Supabase in production, Docker locally) |
| Shared | Zod schemas and ranking logic used by both sides |
| Hosting | Vercel: static web app, plus the API as a serverless function on the same origin |
| Testing | Vitest, Supertest |

## Repository layout

```
apps/
  api/          Express API, Prisma schema, migrations, seed and import scripts
  web/          React + Vite frontend
packages/
  shared/       Zod schemas, constants, and ranking logic
api/
  index.ts      Vercel serverless entry that wraps the Express app
vercel.json     Build command, output directory, and /api + SPA rewrites
```

## Running locally

Requires **Node.js 20.19 or newer** and **Docker** (for the local database).

```bash
# 1. Install dependencies for every workspace
npm install

# 2. Start Postgres
docker compose up -d

# 3. Configure the API
cp apps/api/.env.example apps/api/.env
#    Then set at least:
#      DATABASE_URL=postgresql://ubcaccessmap:ubcaccessmap@localhost:5432/ubcaccessmap
#      DIRECT_URL=<same as DATABASE_URL when not using a connection pooler>
#      SESSION_SECRET=<any random string, 16+ characters>

# 4. Create the schema and load data
npm run db:generate
npm run db:migrate      # local database only, see the note below
npm run db:import       # UBC building footprints from UBC Geodata
npm run db:seed         # curated washrooms and access facts

# 5. Run the API (:4000) and the web app (:5173)
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` to the API.

**Signing in locally:** without a Resend key or SMTP credentials, the API logs each magic link to its console instead of emailing it. Copy the link from the terminal.

**Migrations against a shared database:** `npm run db:migrate` runs `prisma migrate dev`, which can offer to reset the database. Against Supabase or any database with real data, use `npm run db:migrate:deploy --workspace=api` instead.

### Environment variables

These are set in `apps/api/.env` locally and in the project settings on Vercel.

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string. On Supabase, use the transaction pooler (port 6543) with `?pgbouncer=true&connection_limit=1`. |
| `DIRECT_URL` | yes | Direct connection (port 5432), used for migrations. |
| `SESSION_SECRET` | yes | At least 16 characters. Use a fresh value per environment. |
| `NODE_ENV` | | `development` (default), `test`, or `production`. |
| `WEB_ORIGIN` / `API_ORIGIN` | | Default to `http://localhost:5173` and `http://localhost:4000`. Set both to the deployed origin in production. |
| `COOKIE_SECURE` | | `true` or `false`. If unset, the session cookie is secure in production and not in development. |
| `ADMIN_EMAILS` | | Comma-separated emails that get admin access. This list is the only source of admin access: removing an email removes it, and leaving it empty means there are no admins. |
| `CRON_SECRET` | production | Random string of at least 16 letters and numbers. Vercel sends it to the daily cleanup job at `/api/cron/cleanup`, which refuses every request while it is unset. |
| `RESEND_API_KEY` | production | Sends magic links through [Resend](https://resend.com). Use a key with sending access only. Sign-in won't work in production without this or SMTP. |
| `EMAIL_FROM` | | Sender used with Resend. Defaults to `UBC Access Map <noreply@ubcaccessmap.xyz>`, and must be on a domain verified in Resend. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | | Alternative to Resend, ignored when `RESEND_API_KEY` is set. Defaults to Gmail SMTP on port 465. |

## Scripts

Run these from the repository root.

| Command | What it does |
|---|---|
| `npm run dev` | API and web app in watch mode |
| `npm run build` | Builds `shared`, then typechecks the API and builds the web app |
| `npm run typecheck` | Typechecks every workspace and the serverless entry |
| `npm run lint` | ESLint |
| `npm test` | Unit tests in every workspace |
| `npm run db:generate` | Generates the Prisma client |
| `npm run db:migrate` | `prisma migrate dev` (local only) |
| `npm run db:import` | Imports building footprints from UBC's open data |
| `npm run db:seed` | Seeds curated washroom data |

Tests that need a real database (parallel sign-ins, for example) are skipped unless `TEST_DATABASE_URL` points at a migrated Postgres. They create and delete their own rows, so use a local database, never production.

`npm run e2e` runs the end-to-end spec in `apps/web/e2e`. It needs a migrated and seeded database, and Chromium, which `npx playwright install chromium` downloads once. It starts both dev servers if they aren't already running; set `E2E_API_PORT` and `E2E_WEB_PORT` to use ports other than 4000 and 5173.

## Deployment

The app deploys to Vercel from `main`. `vercel.json` handles the setup:

- builds `packages/shared` and the web app, and serves `apps/web/dist` as static files;
- rewrites every `/api/*` path to the serverless function in `api/index.ts`, which runs the Express app;
- rewrites everything else to `index.html` for client-side routing;
- runs `/api/cron/cleanup` once a day to delete expired sign-in links, sessions, and rate-limit counts.

The web app and API share one origin, which is why the session cookie works with `sameSite: "lax"` and no proxy. Keep them on the same domain.

After changing the Prisma schema, apply migrations to production with `npm run db:migrate:deploy --workspace=api`, run against the production `DIRECT_URL`.

## Data

- **Buildings** come from [UBC Geodata's open building dataset](https://github.com/UBCGeodata/ubc-geospatial-opendata). Residences, UNA neighbourhoods, and non-UBC institutions are filtered out, so the map shows only buildings students can generally use.
- **Washrooms** include the curated [seed](apps/api/prisma/seed.ts) and [UBCV Inclusive Washrooms](https://ubc.maps.arcgis.com/apps/instant/sidebar/index.html?appid=5f2abb4d25684beea6eaf79712d4e1bc). The [December 2026 snapshot](apps/api/prisma/migrations/20261226000000_ubc_inclusive_washrooms/migration.sql) uses the shared records in ArcGIS layers 10 and 11 once. It includes accessible or all-gender rooms in mapped buildings, excluding restricted access, missing details and conflicting room numbers (ANGU 483, MOA 205, BRCK 1071 and 2075). Room IDs use UBC's WASH_UID. Existing community records without room numbers may overlap and need on-site confirmation before merging.
- **Access facts** keep UBC's general accessibility designation in the room name and directions. Only explicit stall notes qualify for the accessible-stall filter. Baby-change data comes from BABY_CHANGE. Missing facts and floors stay unknown. No site visit is implied.
- **Building hours** are regular Vancouver schedules from [UBC Learning Spaces](https://learningspaces.ubc.ca/find-a-space/), [UBC Library](https://libcal.library.ubc.ca/hours) and individual venues. Each schedule has its source URL in the snapshot. Holidays, exams and events can change hours. A venue schedule only covers the named space.
- **Loading the snapshot** uses the normal migration on populated databases. For a new database, run the building import before the seed as shown above. The seed replays the same single SQL statement. It skips existing room IDs and preserves custom hours.
- **Basemap:** © [OpenFreeMap](https://openfreemap.org), with data © OpenStreetMap contributors.

Coverage is still growing. Signed-in users can add a missing washroom from its building's panel, or report a wrong one from the washroom's panel. Both go to an admin at `/moderate`, and an added washroom isn't public until it's approved. Approved ones are marked as community reports, not as verified.
