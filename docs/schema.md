# Schema

[db/schema.sql](../db/schema.sql) defines the `stock` schema. All identity keys and foreign keys below are PostgreSQL integers. Both assignment keys are required by the composite primary key.

## Table by table

| Table | Columns | Notes |
|---|---|---|
| `accounts` | `id` integer identity PK; `email` text unique not null; `role` text not null, check in (`manager`, `staff`); `provider_id` uuid unique null; `password_hash` text null | `provider_id` links to the Supabase user in hosted mode; `password_hash` (scrypt) is used only in local mode |
| `sessions` | `token_hash` text PK; `account_id` integer not null → accounts; `expires_at` timestamptz not null | Stores a SHA-256 of the cookie token, never the token; 8-hour lifetime |
| `categories` | `id` identity PK; `name` text unique not null, check `trim(name) <> ''` | The managed category list |
| `locations` | `id` identity PK; `name` text unique not null, check `trim(name) <> ''` | |
| `assignments` | `account_id` → accounts; `location_id` → locations; PK (`account_id`, `location_id`) | Staff ↔ location join table |
| `items` | `id` identity PK; `sku` text unique not null; `name`, `description`, `unit` text not null; `reorder_level` numeric(14,3) not null, check `>= 0`; `category_id` → categories not null; `archived` boolean not null default false | No quantity column |
| `movements` | `id` identity PK; `item_id` → items not null; `kind` text not null, check in (`receipt`, `issue`, `transfer`, `adjustment`); `quantity` numeric(14,3) not null; `location_id` → locations not null; `destination_id` → locations null; `actor_id` → accounts not null; `reason` text not null default `''`; `at` timestamptz not null default `clock_timestamp()` | The ledger. Indexed on `(item_id, at, id)` and `(at)` |
| `events` | `id` identity PK; `item_id` → items not null; `actor_id` → accounts not null; `at` timestamptz not null default `clock_timestamp()`; `kind` text not null, check in (`created`, `changed`, `note`); `field`, `old_value`, `new_value` text | The item timeline. Field changes use `field/old_value/new_value`; a note's text is stored in `new_value`. Indexed on `(item_id, at, id)` |
| `dismissals` | `item_id` integer PK → items; `actor_id` → accounts not null; `at` timestamptz not null default `now()` | At most one dismissal per item, shared across both roles |

Three views derive everything the brief says must not be stored:

- `legs`: turns each movement into signed per-location amounts. Adjustments retain their sign. Receipts add at `location_id`; issues and transfers subtract at `location_id`; a transfer additionally adds the same quantity at `destination_id`.
- `balances`: `sum(delta)` from `legs` per item and location. This is the on-hand quantity.
- `catalog`: each item with its category name and `total`, the on-hand summed across all locations. The list, alerts, and dashboard all read this.

## One-to-many versus many-to-many

- **One-to-many:** category → items; item → movements; item → events; location → movements (as source, and separately as destination); account → movements and events (as the actor); account → sessions.
- **Many-to-many:** accounts ↔ locations through `assignments`.
- **One-to-one at most:** item ↔ dismissal (the item id is the primary key).
- **Transfers** are one row with two location references (source and destination), not two rows. `legs` expands them when balances are computed.

## What the database enforces, and what application code enforces

### Database constraints

- Primary keys, foreign keys, NOT NULL, unique `sku`, category name, location name, account email.
- `role` and `kind` restricted to their allowed values; `reorder_level >= 0`; non-blank category and location names.
- Movement rules: quantity is non-zero, and positive unless the kind is `adjustment`; `destination_id` is present exactly when the kind is `transfer`; source and destination differ; an adjustment must have a non-blank `reason`. These hold even if a code path forgets them.
- Append-only history: statement-level triggers on `movements` and `events` raise "History is append-only" on UPDATE, DELETE and TRUNCATE. There are no cascading deletes, so history cannot disappear through a parent row.

### Application checks

- Who may do what: `manager(actor)` for manager-only operations; for staff, assignment to every location touched by a movement.
- No location may go negative: read the balance and compare inside a transaction holding a row lock on the item.
- Archived items refuse new movements.
- Writing `events` rows with old and new values when an item is edited, in the same transaction as the update.
- Clearing a dismissal once an item's total is above its reorder level.
- Input shape: numbers with at most three decimals, CSV validation and the per-row report.
- Session validity (expiry) and the mapping from Supabase identity to account.

PostgreSQL checks individual ledger rows and protects history. The movement transaction checks the current balance and staff assignments under locks because those rules depend on other rows.

## What I deliberately denormalised

- `events.old_value` and `new_value` are text snapshots. A renamed category still shows its old name in earlier timeline entries, and a category change logs names, not ids.
- Notes share the `events` table with field changes so one ordered query yields the whole timeline.
- A shared category rename writes one `category_name` event per linked item, including archived items, in the rename transaction. This duplicates the two labels but preserves historical membership.
- The ledger stores movement quantities. The three views derive balances on demand.

## What would break first at 100× the data

1. **Repeated balance aggregation** is the first bottleneck I would measure. The catalog count, page, dashboard and periodic badge checks all draw on the ledger. Compare execution plans at 100× volume before changing indexes or combining reads. Keep balances derived from movements.
2. **Sorting by on-hand** must compute totals for every matching item before it can order and page. Offset pagination (`limit 10 offset n`) also gets slower on deep pages, and the total match count is a separate full query.
3. **Dashboard time-window queries** scan `movements` by `at`; the single index on `at` helps, but distinct-items-this-week and weekly sums grow linearly.
4. **No index on `destination_id`**, so the second half of `legs` can't use one for per-location lookups.
5. **Timeline and movement history on the item page** are unbounded lists; a very busy item will need pagination.
6. **The item row lock** serialises all writes for one item. It is the right trade-off now, but a very hot SKU would queue up.
7. **CSV import** runs each row in its own transaction with several lookup queries; very large files would need batching.
8. **Expired sessions** fail authentication but have no scheduled cleanup.
9. **Connection pool of 6** against a free-tier database can queue concurrent reads.

Known simplification: "today" and "this week" in the dashboard use the database's UTC time, not the viewer's local time zone.
