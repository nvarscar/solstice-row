# Pledges Feature

Add a per-team public pledge link (flat $ or $/km pledges, multi-row submission) with display on the team management page and a dedicated admin tab to view/mark pledges as received.

## Data model (`lib/db.ts`)

- **`teams` table**: add column `pledge_token TEXT NOT NULL DEFAULT ''` (via `ALTER TABLE` try/catch, same pattern as `manage_token`). Generated with `crypto.randomUUID()` at registration time in `app/api/registrations/route.ts`, alongside `manageToken`. Returned in the registration response as `pledgeToken`.
- **New `pledges` table**:
  ```sql
  CREATE TABLE IF NOT EXISTS pledges (
    id          TEXT PRIMARY KEY,
    team_id     TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    email       TEXT NOT NULL,
    type        TEXT NOT NULL DEFAULT 'flat',   -- 'flat' | 'per_km'
    amount      REAL NOT NULL DEFAULT 0,
    received    INTEGER NOT NULL DEFAULT 0,
    received_at TEXT,
    created_at  TEXT NOT NULL
  );
  ```
- New `Pledge` interface + helper functions in `lib/db.ts`:
  - `getTeamByPledgeToken(db, token): Team | null`
  - `getPledgesForTeam(db, teamId): Pledge[]`
  - `getAllPledges(db): (Pledge & { teamName: string })[]` — for admin tab, joined with team name
  - `createPledges(db, teamId, entries: {name, email, type, amount}[]): Pledge[]` — bulk insert in a transaction
  - `markPledgeReceived(db, pledgeId, received: boolean): Pledge | null`

## Public pledge submission page

- **Route**: `app/pledge/[token]/page.tsx` (server component) — looks up team via `getTeamByPledgeToken`; 404 if not found. Passes `token`, `team.name`, `siteKey` (Turnstile) to a client component.
- **Client component**: `app/pledge/[token]/PledgeForm.tsx` — mirrors `RegisterForm.tsx` structure/styling:
  - Dynamic list of pledge rows, each with: Name, Email, Type toggle (Flat $ / $ per km), Amount. Starts with 1 row.
  - "Add another pledge" button appends a row; each row has a remove (✕) button (disabled when only 1 row remains).
  - Single Turnstile widget for the whole submission (not per row).
  - On submit: `POST /api/pledge/[token]` with `{ pledges: [...], turnstileToken }`.
  - Success screen confirming submission (no manage link shown here — this page has no elevated access).

## API routes

- **`app/api/pledge/[token]/route.ts`**:
  - `POST`: validate team exists via token, verify Turnstile (reuse same verification logic as `app/api/registrations/route.ts`, likely factored into `lib/turnstile.ts` or duplicated inline), validate each row (name/email required, email regex, amount > 0, type in `['flat','per_km']`, length limits), then `createPledges`. Returns created pledges.
  - `GET`: optional — not required for the public page, skip unless needed for confirmation re-fetch.

- **`app/api/team/[token]/pledges/route.ts`** (uses `manage_token`, for the team management page):
  - `GET`: returns pledges for the team (via `getTeamByToken` then `getPledgesForTeam`).

- **Admin endpoints** (session-protected, following existing `app/api/content/teams/[id]/route.ts` auth pattern):
  - **`app/api/content/pledges/route.ts`**: `GET` → `getAllPledges` (all teams, for the Pledges tab).
  - **`app/api/content/pledges/[id]/route.ts`**: `PATCH` body `{ received: boolean }` → `markPledgeReceived`.

## Team management page (`app/team/[token]/ManagePage.tsx`)

- Fetch pledges client-side on mount via `GET /api/team/[token]/pledges` (or pass as `initialPledges` prop from the server `page.tsx`, following the same pattern as `initialShifts`).
- Also fetch/display the team's `pledge_token` to show a copyable "Pledge Link" box near the existing "Manage link" copy widget at the top (same UX as the manage-link copy button), so captains can share it.
- New section below "Crew Schedule": **"Pledges"** table (Name, Email, Type, Amount, Received status badge), with a footer/summary row showing:
  - Total pledged (sum of `type='flat'` amounts)
  - Total per-km pledged (sum of `type='per_km'` amounts)
  - Read-only — no receive checkbox here (that's admin-only per user's request).

## Registration success screen (`app/register/RegisterForm.tsx`)

- Alongside the existing "Your Team Management Link" card, add a second card "Your Pledge Link" showing `${origin}/pledge/${pledgeToken}` with the same copy-button UX, so captains have both links immediately.

## Admin dashboard (`app/admin/dashboard/page.tsx`)

- Add `"pledges"` to the `Tab` union type and to the tab bar (icon suggestion: `HandCoins` or `DollarSign` from lucide-react).
- New component file `app/admin/dashboard/PledgesTab.tsx` (mirrors `PhotosTab.tsx` pattern — self-contained, fetches its own data):
  - Fetches `GET /api/content/pledges` on mount.
  - Groups pledges by team (team name as section header), each with a table: Name, Email, Type, Amount, Received (checkbox), Submitted date.
  - Checkbox `onChange` → `PATCH /api/content/pledges/[id]` with `{ received }`, optimistic UI update.
  - Per-team subtotal (flat total + per-km total) shown under each team's table.

## Validation & limits (mirroring `app/api/registrations/route.ts`)

- Email regex `^[^\s@]+@[^\s@]+\.[^\s@]+$`.
- Max lengths: name 100, email 254.
- Amount: numeric, `> 0`, reasonable upper bound (e.g. 1,000,000) to block abuse.
- Cap max rows per submission (e.g. 20) to prevent spam via a single request.
- Turnstile required, verified server-side exactly like registration.

## Testing

- `tests/lib/db.test.ts` (or new `tests/lib/pledges.test.ts`): schema creation, `createPledges`, `getPledgesForTeam`, `markPledgeReceived`, `getAllPledges`, cascade delete when team removed.
- New API route tests for `/api/pledge/[token]` (validation failures, Turnstile failure, success) and `/api/content/pledges/[id]` (auth-gated PATCH).

## Out of scope / assumptions

- No editing/deleting individual pledges by captains or admins — only "received" toggle.
- No email notifications on pledge submission.
- Currency displayed as `$` (existing convention, e.g. `pledgePerKm` field) — no i18n/multi-currency.
- Per-km total is a rate sum (not multiplied by actual km rowed); actual fundraising totals from per-km pledges are a manual/future calculation.
