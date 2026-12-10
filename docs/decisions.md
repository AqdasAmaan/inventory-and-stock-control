# Decisions

## Decision 1 — On-hand is derived through views, never stored

- **Choice** · `legs` → `balances` → `catalog` views compute on-hand per location and in total from `movements`. Only movements store quantities. Items have no stored balance.
- **Alternatives** · A `quantity_on_hand` column (or balance table) updated with each movement.
- **Rationale** · The brief forbids a stored or editable number, and a stored number is exactly what drifts from reality in the spreadsheet the client has today. Cost: every list, alert and dashboard read recomputes totals (see `schema.md`).

## Decision 2 — A transfer is one ledger row with a destination

- **Choice** · One `movements` row with `location_id` (source) and `destination_id`, expanded into two signed amounts by the `legs` view. A CHECK ties `destination_id` to `kind = 'transfer'`.
- **Alternatives** · Two rows per transfer (out and in) linked by a transfer id.
- **Rationale** · One row is physically indivisible, so it cannot end up half-recorded, and it matches the brief's "a transfer records both the source and destination". The cost is that balance logic lives in the view, and counts such as "movements today" must count a transfer once.

## Decision 3 — Serialise writes with a row lock on the item

- **Choice** · Every write that changes balance starts with `select ... from items where id=$1 for no key update`, then reads the balance and inserts, all in one transaction.
- **Alternatives** · Checking the balance without a lock; advisory locks; higher isolation levels with retries.
- **Rationale** · Without a lock, two concurrent transfers could both pass the "enough stock" check. A row lock is simple, per item (different items don't block each other), and easy to explain. A test fires two competing transfers of 5 against 6 available and asserts exactly one succeeds and the balances are 1 and 9.

## Decision 4 — Append-only enforced by database triggers

- **Choice** · Statement-level triggers on `movements` and `events` that raise on UPDATE, DELETE and TRUNCATE, and no cascading deletes.
- **Alternatives** · Relying on the application never to expose an edit or delete.
- **Rationale** · The guarantee should be a property of the data, so it holds against a future bug or a manual query, and applies to managers too. A table owner could still drop the trigger, which I accept. A test confirms a DELETE is refused.

## Decision 5 — Authentication delegated, authorisation owned

- **Choice** · Hosted mode asks Supabase Auth only to verify the email and password, then maps the user to my `accounts` row (`provider_id`) and issues my own session (random token, SHA-256 hash in `sessions`, httpOnly cookie, 8 hours). Role and location assignments live in my database and are checked on the server for every write. A `local` mode with scrypt-hashed passwords exists for development and tests.
- **Alternatives** · Writing all password handling myself in production; trusting a role claim from the browser or token; hiding forbidden buttons as the only control.
- **Rationale** · Less security-sensitive code to write and defend, while the rules the brief cares about (roles enforced on the server) stay in code I can read and test. The cost is two sign-in paths to maintain.

## Decision 6 — Alert dismissal is cleared when stock recovers

- **Choice** · A `dismissals` row per item. `dismiss` only inserts if the item is currently at or below its reorder level. `clearRecovered` deletes the row inside any transaction (a movement, or an item edit that changes the reorder level) that leaves the total above the reorder level.
- **Alternatives** · A permanent "dismissed" flag; reconstructing "was it above the level since the dismissal?" from ledger history on every read.
- **Rationale** · The reappearance rule is a state change, so clearing the dismissal at the moment of recovery is simple and cheap to read. The cost is that every path that can change balance or reorder level must call it. A test runs the sequence: low, dismiss, rise above, fall back, alert visible again, and also shows that a further fall while still low stays dismissed.

## Decision 7 — Plain SQL with `pg`, server actions, one deployable

- **Choice** · Hand-written SQL via `pg`, Next.js server actions for writes, route handlers for CSV uploads, downloads and the open-alert count, one Render web service.
- **Alternatives** · An ORM; a separate API service; a REST layer for every write.
- **Rationale** · The riskiest code is a transaction (lock, read balance, insert) plus aggregate queries, and both are clearer as SQL. One deployable is cheaper to host and to explain. Imports reuse `saveItem` and `move` one row at a time, each in its own transaction, so a bad row is reported and the valid rows still land.

## Decision 8 — Refresh the shared low-stock badge after a dismissal

- **Choice** · The server supplies the initial count. The badge checks the authenticated count endpoint on navigation, when the tab becomes visible and every 15 seconds while visible. A change refreshes the layout and page together.
- **Alternatives** · Reading the count only when the layout rendered avoided background requests. Updating only the manager’s badge after a dismissal would also save requests, but both approaches left other sessions stale.
- **Rationale** · A shared dismissal should be visible to staff. Each visible tab makes one periodic query every 15 seconds, plus checks on navigation and return. Changes that leave the count unchanged can still go unnoticed.
- **Reversal** · I initially relied on the layout query. A staff session showed two alerts in the list and three on the badge after a manager dismissed one. [Commit a7cf104](https://github.com/AqdasAmaan/inventory-and-stock-control/commit/a7cf104) added the refresh checks. In a later hosted test, both badges fell from five to four without a manual reload.

## Decision 9 — Recording shared category renames

- **Choice** · Approach A writes one event per linked item, including archived items. One bulk insert records the previous label, new label, manager and timestamp in the same transaction as the rename.
- **Alternatives** · Approach B stores one event per category rename. Showing it on the right timelines requires historical membership tracking. Approach C versions category labels by effective date. It supports historical reports but requires a migration and date-based joins to past assignments.
- **Rationale** · For a small distributor with a handful of locations, I expect renames to be infrequent. A category with 1,000 items produces 1,000 events per rename, but each timeline remains a direct query and preserves the labels after reassignment.
- **Consistency** · The rename locks the category. Reassignments lock both categories in ID order. Saving an unchanged name adds no events, and an audit failure rolls back the rename.
