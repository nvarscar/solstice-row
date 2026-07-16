# Agent Guidelines — Solstice Row

## Environment

There are two supported ways to work on this project. Pick whichever matches where you're actually running — don't mix the two in the same session.

### Option A — External Docker (bare host, no local Node)

**There is no local Node.js on the host.** Never run `npm`, `npx`, or `node` directly on the host shell — always go through Docker.

### Option B — VS Code Dev Container

Open the repo with "Dev Containers: Reopen in Container" (`.devcontainer/`). That container image has Node, npm, and the native build toolchain (`python3`/`make`/`g++`, needed for `better-sqlite3`) baked in, so inside its integrated terminal you run `npm`, `npx`, `node`, `npm run dev`, etc. **directly** — no `docker compose` wrapper required for everyday work.

The dev container also bind-mounts the host's `/var/run/docker.sock` (via the `docker-outside-of-docker` feature), so `docker` / `docker compose` still work from inside it if you need to exercise the external stack below (e.g. a production build check, or `docker-compose.yml`) without leaving VS Code.

## Development

Start the dev stack (hot-reload, port 3000):

```bash
docker compose -f docker-compose.dev.yml up --build
```

Run one-off npm commands (install, add a package, etc.):

```bash
docker compose -f docker-compose.dev.yml run --rm web npm <command>
```

Inside the **Dev Container** (Option B), skip both of the above and just run `npm run dev` / `npm <command>` directly.

## Verify a Build

Always run a production build to confirm no TypeScript or compilation errors before finishing a task:

```bash
docker run --rm -v "$(pwd)":/app -w /app node:lts-alpine sh -c "apk add --no-cache python3 make g++ && npm install && npm run build"
```

> `better-sqlite3` is a native module — build tools are required even for the type-check build.

> Note: `rm -rf .next` will fail if `.next` was built by Docker (root-owned). Omit it — Next.js will overwrite it.

A passing build prints `✓ Compiled successfully` with no `Type error:` lines.

## Production

```bash
docker compose up --build -d
```

Runs `next start` (compiled build). Rebuild the image after any code change — source is **not** volume-mounted in production.

## Key Conventions

- **`proxy.ts`** (repo root) — Next.js 16 auth proxy (replaces `middleware.ts`). Export the function as `proxy`, not `middleware`.
- **`params` in route handlers** — always `Promise<{ ... }>`, must be `await`ed (Next.js 15+ breaking change).
- **`cookies()`** — always `await cookies()` in server components and route handlers.
- **Tailwind** — v4; config in `tailwind.config.ts` referenced via `@config` in `app/globals.css`. PostCSS plugin is `@tailwindcss/postcss`, not `tailwindcss`.
- **Content files** — `content/*.json` are runtime data for event, schedule, and sponsors. Edit via admin panel at `/admin` or directly in the files.
- **Teams persistence** — team registrations are stored in **SQLite** (`teams.db`). Location depends on `DATA_DIR`: in the external-Docker stack it's the `solstice_data` volume at `/data/teams.db`; in the Dev Container (where `DATA_DIR` is unset) `lib/db.ts` falls back to `content/teams.db`. The DB is created automatically on first access via `lib/db.ts` (`getDb()`). All team reads/writes go through `lib/db.ts`. Per-team updates use `PATCH /api/content/teams/:id`; deletions use `DELETE /api/content/teams/:id`.
- **`better-sqlite3`** — native addon; the Dockerfile adds `python3 make g++` in all `npm ci` stages. `serverExternalPackages: ["better-sqlite3"]` in `next.config.mjs` prevents webpack from bundling it.
- **Colours** — never hardcode hex values; use theme tokens from `tailwind.config.ts` (e.g. `forest-900`, `solstice-gold`).
- **`next dev` hostname** — the dev script already passes `-H 0.0.0.0`; do not remove this or the server won't be reachable from the host.
