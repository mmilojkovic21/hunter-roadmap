<img src="docs/logo.svg" width="96" alt="">

# Hunter Roadmap

**English** · [Srpski](README.sr.md)

A self-hosted learning app that turns studying into an RPG-style progression system: ranks E→S, levels and XP, daily streaks, a skill map, daily and penalty quests, and boss tests per region. Its game-window look takes inspiration from the "system window" style of progression-fantasy anime. All UI and design assets are original.

The app is **content-agnostic**. Everything you learn comes from a **content pack** (an open JSON format, `hunter-pack/1`), so the same app works for full stack development, cybersecurity, German, or philosophy. The bundled pack is a full stack .NET interview-preparation course: 89 chapters, 445 test questions and 392 interview flashcards, written in Serbian and checked against official documentation (Microsoft Learn, MDN, react.dev, PostgreSQL and SQL Server docs, OWASP).

> The UI is available in Serbian and English; switch with **SR | EN** in the top bar, on the sign-in page or in Settings. The bundled course (lessons, tests, cards) is in Serbian, because the app is built for my own interview preparation.

| Status | Skill map |
|---|---|
| ![Status window with rank, level, XP and stats](docs/screenshots/status.png) | ![Skill map with regions, chapters and details](docs/screenshots/map.png) |
| **Chapter** | **Test ("dungeon")** |
| ![Chapter with steps, lesson and rewards](docs/screenshots/chapter.png) | ![Chapter test with progress and answer options](docs/screenshots/test.png) |

**Stack:** ASP.NET Core 10 (minimal API, EF Core, PostgreSQL) · React 19 + TypeScript 7 + Vite 8 (TanStack Query, React Router) · Docker Compose · xUnit, Testcontainers, Vitest, Playwright

## What it does

- **Status:** level, XP bar, rank, streak, stats (one per area of the pack) with free points to assign.
- **Skill map:** regions as gates with their own rank and completion percentage; chapters marked as cleared, in progress or new.
- **Chapter:** lesson, a "deeper" section, a hands-on exercise as a checklist, interview flashcards and sources. Each step gives XP once.
- **Tests:** options are shuffled on every attempt, and the server grades them. Correct answers never reach the browser before you submit. Wrong answers go to "weak spots".
- **Daily quest:** 3–4 tasks picked from your next steps and sized to your daily goal in minutes. Finishing it gives a free stat point.
- **Penalty quest:** if yesterday's daily quest was not finished, you first review your weak spots. Skipping it breaks the streak. It can be turned off.
- **Boss test:** once every chapter of a region is cleared, you get 20–25 random questions from the whole region. The pass mark is 80% and the reward is +500 XP.
- **Interview arena:** the pack's interview flashcards with spaced repetition (Leitner boxes of 1/3/7/14 days, at most 10 new cards a day), filtered by area, with keyboard shortcuts and readiness per area. A card's box is replayed from its ratings, like XP. Reviewing cards is also a task in the daily quest.
- **Interview simulation:** 45 minutes with a timer: 10 cards from every area (weakest first), one whiteboard task and one STAR story, self-assessed. Each report is saved, so progress per area shows over time.
- **Inventory:** titles, badges and items computed from events, like XP: a 7-day streak, the first cleared region and every beaten boss give titles and badges; a postponement token moves a penalty to tomorrow without breaking the streak; a focus stone makes the next free point worth 2. Nothing to buy and nothing random.
- **Shadow army:** a mastered chapter (test ≥ 90%, exercise done, every card once at 7+ days) is extracted as a shadow. Its cards then climb to 60 days (soldier, knight, elite knight, commander), and its strength is the share of cards that have not failed in the last 60 days; at 0% it dissolves and the chapter is a weak spot again.
- **Library:** upload a pack as a `.zip`. It is validated before import, and errors are shown per field. You can switch between packs.
- **Accounts:** registration and sign-in with an HttpOnly cookie. Progress, streak and settings are per user; packs are shared, and only an admin uploads them.
- **Settings:** 4 themes, glow, scan lines, reduced motion, daily goal, and sound per device (system sounds and quiet interface sounds, volume).
- **System sounds:** level up, the dungeon gate, a new rank, the boss, system messages and other moments have their own sound, synthesized in the browser with the Web Audio API: no audio files, no licenses, no extra library. Off by default.
- **Accessibility:** real buttons and links, ARIA for tabs, switches and dialogs, visible focus, 44 px touch targets, text contrast ≥ 4.5:1. Every animation falls back to a short fade under `prefers-reduced-motion`.

## Engineering highlights

These are the decisions I would walk through in an interview:

- **Game rules are pure functions.** `Hunter.Core` has no NuGet dependencies, no database and no HTTP. It holds levels, ranks, streaks, grading, and the daily quest, penalty, free point, boss and spaced-repetition rules, and it is covered by 74 xUnit tests. Endpoints and services only call these rules.
- **Per-user data that no query can forget.** Every progress row has a `UserId`, and an EF Core global query filter limits each request to the signed-in user; `SaveChanges` stamps the owner and refuses rows without one. An integration test checks that user A never sees user B's progress.
- **Cookie auth, not JWT in the browser.** ASP.NET Core Identity with `MapIdentityApi`: the cookie is HttpOnly and SameSite=Strict, pack upload also needs an antiforgery token, and the first account becomes admin and takes over progress made before accounts existed.
- **XP is an event, not a number.** Total XP, level and streak are computed from `XpEvent` rows, never stored as counters. A unique index on step completion stops the same step from paying twice, even under concurrent requests.
- **Rank comes from completion, not XP.** Rank is based on the percentage of chapters cleared, so it cannot be "farmed" by repeating easy steps.
- **The server is the only source of truth for grading.** `PublicQuestion` has no `Correct` or `Why` fields. Correct answers and explanations come back only in the result of a submission.
- **Packs are untrusted input.** Every pack goes through `PackValidator`, which catches unknown stats, chapters outside the structure, out-of-range answers and sources without links. Markdown is rendered without raw HTML.
- **A plain architecture on purpose.** Requests go endpoint → service → `DbContext`, with no MediatR or AutoMapper. There are two projects (rules + API), a modular monolith that can grow into more layers when needed.
- **DI lifetimes are handled correctly.** The singleton pack catalog creates its own scope instead of capturing a scoped `DbContext` (the captive dependency problem).
- **Typed contract.** `Contracts.cs` and `web/src/api.ts` change together. Minimal API endpoints return `TypedResults` (`Results<Ok<T>, NotFound>`), so the OpenAPI description is accurate.
- **The frontend stays small.** Routes are lazy-loaded (initial JS ~354 kB), and the Markdown renderer is only in the chapter chunk. Server state lives in TanStack Query, and the boot screen is plain HTML/CSS, so it shows before the JS bundle loads.
- **Schema changes go through EF Core migrations,** applied automatically at startup.

## Testing

| Level | Tools | What is covered |
|---|---|---|
| Unit | xUnit (96 tests) | all game rules in `Hunter.Core` |
| Integration | `WebApplicationFactory<Program>` + Testcontainers PostgreSQL (63 tests) | interview arena and spaced repetition, STAR stories, interview simulation, inventory, shadow army, accounts and per-user isolation, admin-only upload with antiforgery, pack import and activation, rejected invalid zip, XP paid once, answers hidden before submit, test pass/fail, daily and penalty quests, free points, boss |
| Frontend unit | Vitest (46 tests) | answer shuffling, count-up animation, boot timing, inline code in questions, sign-in error messages, password rank, system toasts, main menu rules, sound settings |
| End-to-end | Playwright in real Chrome (25 tests) | full flows: sign-up and sign-out, sign-in animations (password rank, player awakening, error shake), interview arena from the keyboard, STAR stories, timed interview simulation, steps and +XP, level up, test gate, daily quest, penalty dialog, boss and region clear, reduced motion |

E2E tests run against a separate Compose project (`hunter-e2e`, port 8099, its own database), so they never touch your local progress. They use Playwright's Chromium, downloaded once with `cd web && npx playwright install chromium`.

## Getting started

You only need Docker.

```bash
cp .env.example .env          # optional: a different database password
docker compose up --build
```

Open **http://localhost:8088** and create an account. On first start the API creates the database (migrations) and imports every pack in `packs/`. The first account becomes the admin and keeps any progress from before accounts existed.

Development with hot reload (database in Docker, API with `dotnet watch`, frontend with Vite):

```bash
tools/dev.sh                  # API :8080, web http://localhost:5173, database :5433
```

Tests:

```bash
cd api && dotnet test         # unit + integration (needs Docker running)
cd web && npm run build && npm test
tools/e2e.sh                  # Playwright E2E against a fresh instance
```

## Project structure

```
api/
  src/Hunter.Core/          game rules and the pack format (reader, validator); no dependencies
  src/Hunter.Api/           minimal API: Endpoints.cs, Contracts.cs, Services/, Data/ (EF Core, migrations)
  tests/Hunter.Core.Tests/  xUnit tests for the rules
  tests/Hunter.Api.Tests/   integration tests (WebApplicationFactory + Testcontainers)
web/
  src/pages/                Status, Map, Chapter, Test, Boss, Library, Settings
  src/components/           window, system notice, penalty dialog, effects
  src/api.ts                typed client (mirrors Contracts.cs)
  e2e/                      Playwright tests
packs/                      packs imported at startup (one folder = one pack)
content/fullstack-dotnet/   Markdown source of the bundled course
tools/                      content → pack build, dev and E2E scripts
examples/                   a small non-IT example pack (folder and .zip)
```

## Content pack format (`hunter-pack/1`)

A pack is a folder (or a `.zip` of it) with two files:

- **pack.json:** `id`, `title`, `description`, `version`, `passPct`, XP per step, `stats` (e.g. `INT` = basics), and `regions` → `levels` → chapter ids.
- **chapters.json:** each chapter has `id`, `title`, `minutes` and a lesson (`lessonMarkdown`) or an external reference. Optional fields: `deeperMarkdown`, `exercise`, interview `cards`, a `test` (question, options, correct index, explanation), `sources` and `boardTasks` (whiteboard SQL or coding tasks with a model solution).

A pack can carry translated names (title, stats, regions, levels, chapter titles) under `translations.en` in `pack.json`; anything missing stays in the pack's own language.

A new version of a pack replaces its content and keeps your progress, because progress is tied to pack and chapter ids. Start from `examples/primer-filozofija`.

## Roadmap

- ✅ Phase 1: core app (status, map, chapters, tests, library, settings)
- ✅ Phase 2: migrations, integration and E2E tests, daily and penalty quests, free points, boss tests, animations, boot screen
- ✅ Phase 3: new "system window" UI, user accounts (ASP.NET Core Identity, cookie auth, per-user data via global query filters), spaced-repetition interview arena (Leitner boxes 1/3/7/14 days), STAR stories, whiteboard tasks, timed interview simulation, inventory and shadow army
- ⬜ Phase 4: CI/CD and deployment to a VPS behind HTTPS
  - one production container: ASP.NET Core serves both the API and the built React app, bound to localhost behind the host's Nginx + Let's Encrypt
  - forwarded headers from that single proxy, so the auth cookie is `Secure` and rate limits see the real client IP
  - public-instance hardening: configured Admin account, rate-limited sign-up and sign-in, lockout
  - GitHub Actions: build and tests (unit, integration with Testcontainers, E2E), then deploy over an SSH key limited to one command
  - nightly database backup with a tested restore
