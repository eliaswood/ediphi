# Takehome 2026

A React/TypeScript SPA with a TypeScript API and SQLite, plus a thin first pass at
Cost Modeling to build on (see [What's already here](#whats-already-here)).

## Stack

| Layer    | Choice                                                     |
| -------- | ---------------------------------------------------------- |
| Frontend | React + TypeScript SPA, **Vite**, **TanStack Router**      |
| Styling  | **Tailwind CSS v4** + **shadcn/ui** kit in `components/ui` |
| Grid     | **AG Grid Community** (no Enterprise licence)              |
| API      | **Hono** on Node (run with `tsx`)                          |
| Data     | **SQLite** via **Drizzle ORM** (`better-sqlite3` driver)   |
| Shared   | Types in `shared/`, inferred from the Drizzle schema       |

## Getting started

First, install [Node.js](https://nodejs.org/en) at version ≥24. Then in your terminal:

```bash
npm install
npm run dev
```

- Web: http://localhost:4800
- API: http://localhost:4801 (the web dev server proxies `/api` here)

`npm run dev` syncs the schema to the database (`drizzle-kit push`) and then starts
both servers; `app.db` is created and seeded automatically on first run.

## Scripts

| Script              | Does                                                        |
| ------------------- | ----------------------------------------------------------- |
| `npm run dev`       | Syncs the schema, then runs the web + API dev servers       |
| `npm run db:push`   | Applies `server/schema.ts` to the database (no migrations)  |
| `npm run db:seed`   | Reloads the benchmark catalog from the JSON (clean refresh) |
| `npm run build`     | Builds the SPA to `dist/`                                   |
| `npm run typecheck` | Type-checks the client and server                           |
| `npm test`          | Runs the server tests (Node's built-in runner)              |
| `npm run db:reset`  | Deletes `app.db` so it's recreated + reseeded on next start |
| `npm run zip`       | Packages the project up as `ediphi-takehome.zip`            |

`npm run zip` needs git and the `zip` CLI. Add `-- --handout` to build the archive we
send candidates: same contents, plus a fresh repo with a single "Initial state" commit.

## Layout

```
src/               React SPA
  routes/          File-based routes (TanStack Router regenerates routeTree.gen.ts)
  components/      CostGrid, the toolbar pickers, and a small shadcn/ui kit in ui/
  lib/             api.ts (typed fetch wrapper), utils.ts (cn + formatters)
server/            Hono API
  index.ts         Routes
  costModel.ts     Cost-model derivation: stored rows + catalog → the grid
  grouping.ts      Parses and validates a model's grouping
  db.ts            Drizzle connection + first-run seed
  schema.ts        Table definitions (source of truth for shape AND types)
  seed.ts          Loads the benchmark catalog from seed_data.json into SQLite
  seed-cli.ts      `npm run db:seed` entry point (clean reload)
seed_data.json     Seed data: the benchmarked estimates catalog
shared/            Types (inferred from server/schema.ts) used by both sides
drizzle.config.ts  Drizzle Kit config (push-only)
```

## Benchmarked-estimate data

`seed_data.json` is the source of truth for the pre-benchmarked estimates (their use
group instances, per-instance square footage, and sort-coded line items). It's loaded
into read-only SQLite tables — `use_groups`, `sort_fields`, `sort_codes`,
`benchmarked_estimates`, `use_group_instances`, `line_items` — automatically on first
run, and on demand via `npm run db:seed` (re-run it after editing the JSON).

## What's already here

A thin first pass at the workflow, so you're not starting from an empty page. Treat it
as a runway, not a reference: keep it, rework it, or throw it away.

- **Cost models** — create, rename and delete, in `src/routes/index.tsx` (the list) and
  `src/routes/cost-models.$id.tsx` (the workspace).
- **Benchmark and use group selection** — `src/components/CheckPicker.tsx`, a toolbar
  checklist used for both. Each tick saves immediately and answers with the re-derived grid.
- **The comparison grid** — `src/components/CostGrid.tsx`, on AG Grid Community. Row
  grouping is an Enterprise feature, so the server hands over a row tree and the client
  flattens it and renders its own expand/collapse. The cost model's own column sits at
  the far right of the comparables.
- **Sections per use group** — the grid's top level is the tenant use group, the level a
  cost model is expressed in. The catalog prices a level below that, against use group
  instances, so `buildGrid` rolls every instance of a use group within one benchmark up
  into that benchmark's single figure for it.
- **Grouping control** — `src/components/GroupingPicker.tsx` nests up to three sort fields
  below the use group, in any order ("UF1 > MF1"). Every level sums the rows beneath it.
- **Server-side derivation** — `server/costModel.ts` turns the stored cost-model rows
  plus the seeded catalog into that grid. It's a pure function of its inputs, and every
  number in it (Cost/GSF, the model's average) is derived on read rather than stored.
- **Use groups and GSF** — a model starts with every use group, and each one's row takes
  the new project's GSF. A use group that's left out keeps its GSF.
- **Total** — the model's Cost/GSF × the use group's GSF, from the unrounded rate. It
  stays a dash until there's a GSF and a rate.
- **Costs with no use group** — such as general conditions and insurance, in a "Blank" row
  at the bottom. They're measured against the whole building's GSF and averaged over the
  benchmarks that list them.
- **Overrides** — type over any lowest-level cell: a benchmark's Cost/GSF, or the model's
  Cost/GSF or Total. The original stays visible in the bar under the grid
  (`src/components/EditBar.tsx`), with room for a reason.
- **Custom rows** — `src/components/AddRowDialog.tsx` adds a row for a sort code the
  benchmarks don't have. Its values go in as overrides.
- **Edits belong to a grouping** — overrides and custom rows are stored with the grouping
  they were made in. Under any other, a notice says they aren't applied and switches back.
- **Footer** — sums Total, and gives Cost/GSF as total cost ÷ total GSF. It names any use
  group that isn't fully priced yet.
- **Cost-model tables** — the `cost_model*` tables in `server/schema.ts`, alongside the
  read-only catalog.

The grid's numbers are tested in `server/costModel.test.ts` against figures worked out
independently from `seed_data.json`.

## Where to start

- **Add a page:** drop a file in `src/routes/` — the route tree regenerates.
- **Add an endpoint:** add a handler in `server/index.ts`.
- **Change what the grid shows:** `server/costModel.ts` decides the rows, columns and
  numbers; `src/components/CostGrid.tsx` only renders them.
- **Change the data model:** edit `server/schema.ts`, then `npm run db:push`. The
  change is applied in place (additive changes keep your data); no migration files.
  `npm run dev` also pushes on startup, so a restart picks up schema edits too. If a
  rename leaves push asking an interactive question, `npm run db:reset` is the quickest
  way out — the catalog reseeds on the next start.
- **Add a UI primitive:** the kit in `src/components/ui` is plain
  [shadcn/ui](https://ui.shadcn.com) source — copy in whichever components you need.
