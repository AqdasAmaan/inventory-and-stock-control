# Architecture

## What are the moving pieces, and how do they talk to each other?

The application has four main components.

1. **Browser UI.** React 19 pages from the Next.js App Router (`app/`). Pages are server-rendered; forms post to server actions. The browser holds no business rules.
2. **Next.js server (one deployable).** Two entry styles:
   - **Server actions** in `app/actions.ts` for sign-in, sign-out and interactive writes: items, archive/restore, movements, notes, dismissals, categories, locations, staff assignments.
   - **Route handlers** serve `POST /api/import`, `GET /api/export` and the authenticated `GET /api/alerts/count`.
   Business rules live in `lib/inventory.ts` (writes), `lib/queries.ts` (reads), `lib/csv.ts` (import/export), `lib/auth.ts` and `lib/identity.ts` (sessions and sign-in).
3. **PostgreSQL**, accessed with `pg` and plain SQL (`lib/db.ts`, pool of 6, schema `stock`, session time zone UTC). `db/schema.sql` defines tables, views and triggers.
4. **Supabase Auth (hosted mode only).** Used for one thing: checking an email and password. The result is mapped to my own `accounts` row through `provider_id`. Roles, sessions and location assignments are all in my database. In `AUTH_MODE=local` (local development and the tests) passwords are checked against a scrypt hash in `accounts` instead, so no external service is needed.

The browser sends the HttpOnly `stock_session` cookie over HTTPS. The server uses a pooled PostgreSQL connection and contacts Supabase Auth at sign-in.

## Where does each piece run?

| Piece | Runs on |
|---|---|
| Web app (UI, server actions, route handlers) | A single Render free web service (`render.yaml`: `npm ci --include=dev`, `npm run build`, `npm run start`, health check on `/login`) |
| PostgreSQL | Supabase PostgreSQL via the session pooler, reached through the `DATABASE_URL` environment variable |
| Authentication | Supabase Auth (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` on the web service) |
| Local development and tests | A persistent local PostgreSQL cluster (`scripts/local.ps1`); tests create and drop their own database on localhost only |

Infrastructure secrets are supplied through environment variables (`.env.example` has placeholders; `.env.local` is git-ignored). The Supabase service-role key is used only by `scripts/setup.ts` to create the two demo identities and is deliberately not set on the running web service.

Render's free tier sleeps when idle, so the first request after a pause can be slow (noted in `SUBMISSION.md`).

## How a staff transfer reaches the ledger

1. On the item page the staff member submits the movement form. The browser posts to the `submit` server action with `op=move` and the `stock_session` cookie.
2. `requireActor()` hashes the cookie token (SHA-256) and looks it up in `sessions` joined to `accounts`, requiring `expires_at > now()`. No match redirects to `/login`. The role comes from the database, never from the request.
3. `move()` in `lib/inventory.ts` validates the form: kind is one of the four, quantity is a number with at most three decimals, a transfer needs a destination, and source and destination must differ. Adjustments call `manager(actor)` and fail for staff.
4. It opens a transaction and runs `select ... from items where id=$1 for no key update`. That row lock serialises every movement for this item, so two concurrent transfers queue up. If the item is archived it stops here.
5. For staff, it checks `assignments` for **both** the source and the destination location; if either is missing the request is rejected (managers skip this).
6. It reads the source balance from the `balances` view inside the same transaction. If balance minus quantity would be below zero it rejects with "Insufficient stock at this location."
7. It inserts **one** row into `movements` (kind `transfer`, `location_id` = source, `destination_id` = destination). The database re-checks its own constraints (positive quantity, destination present only for transfers, source differs from destination).
8. `clearRecovered()` deletes any alert dismissal for the item if its total is now above the reorder level. Then the transaction commits.
9. The action calls `revalidatePath`, and the page re-renders with new derived balances and the updated alert count. If validation fails, the movement form retains the draft and focuses the affected field when it can identify one.

## How the screens stay consistent

The overview shows up to three open alerts, ordered by the gap between stock and reorder level. The headline low-stock total includes dismissed items. Both use global stock. The shared layout supplies the initial open count. Visible tabs check it every 15 seconds, on navigation and when returning to the tab. A count change refreshes the view. This does not detect every change that leaves the count unchanged.

Inventory search, filters, ordering and pagination run in PostgreSQL. A location filter restricts results to items with ledger activity there and uses that balance for stock sorting. The list keeps the global balance beside the reorder level.

CSV uploads are limited to 1 MB. Each valid item or receipt commits independently through the same write functions as manual entry. The report lists rejected rows with reasons and groups accepted row numbers. Retrying a complete receipt file can duplicate successful rows.

## What did I decide not to build, and why?

- **A stored quantity or balance cache.** On-hand is always computed from the ledger through views.
- **Edit or delete for movements, field changes and notes.** Corrections are new rows (an adjustment with a reason).
- **A separate API or front-end service.** One deployable keeps hosting and explanation simple.
- **A REST layer for ordinary writes.** Server actions already run on the server with the session cookie; file transfers and badge polling use the three route handlers.
- **Row-level security in the database as the permission mechanism.** Permissions are in application code (`manager()`, assignment checks), covered by tests.
- **Own password handling in production.** Hosted mode delegates password checking to Supabase; local mode exists for development and tests only.
- **Background workers and push notifications.** Polling is enough for the shared badge at this scale. Optional features such as email digests would need additional infrastructure and testing.
