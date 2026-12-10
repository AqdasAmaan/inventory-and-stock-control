# Stockroom — Inventory & Stock Control

[Public GitHub repository](https://github.com/AqdasAmaan/inventory-and-stock-control)

[Open Stockroom on Render](https://inventory-and-stock-control.onrender.com) · [Application revision b8b40a4](https://github.com/AqdasAmaan/inventory-and-stock-control/commit/b8b40a4)

Render’s free service can take a minute or more to wake after inactivity. Both demo roles can sign in. Use the manager account for staff assignments and item imports.

## Reviewer access

The following accounts are dedicated demonstration identities on the supplied Supabase project. Local installations generate independent passwords in `.env.local`. The Windows quick start and production build commands are in the [README](README.md).

| Role | Email | Hosted demo password |
|---|---|---|
| Inventory manager | manager@stockroom.example | bac434ac9f5e4912b1e014e0be98e71c |
| Warehouse staff | staff@stockroom.example | 5ff539c52344466ebd1a752dbaa2749a |

The seed includes 13 items across three categories, three locations, eight weeks of movement history, one archived item and staff assignments at the main warehouse and retail floor. Try a transfer between those two locations, then check the item's global balance and both location balances. Open Settings as a manager to change assignments.

## Verification

### Hosted application · 9 December 2026

The latest read-only walkthrough used the redesigned screens with a manager at 1280px and staff at 390px. Both signed in, opened the overview and alerts, filtered by SKU `ST-1005` and Main warehouse, and opened the item’s balances, movement history and timeline. The inventory showed separate Main warehouse, All locations and Reorder level columns.

| Check | Manager | Staff |
|---|---|---|
| Movement choices | Receipt, issue, transfer, adjustment | Receipt, issue, transfer |
| Import panels | Items and receipts | Receipts only |
| Settings | Categories, locations and staff assignments | Direct request returned HTTP 404 |
| Stock export | HTTP 200 with the expected CSV header | HTTP 200 with the same header |
| Alert count after sign-out | HTTP 401 | HTTP 401 |

The first login page timed out during this review. Retrying succeeded for both roles.

### Earlier hosted write checks · `72a0290`

- **CSV imports.** The importer accepted a quoted multiline record on line 3 and a valid record on line 9. It skipped blank lines, flagged malformed quotes on lines 5 and 8, and rejected a negative reorder level on line 7. The receipt importer also rejected a stray quote and a negative quantity.
- **Inventory filters.** Oversized, negative and fractional IDs were ignored. The maximum valid PostgreSQL integer still applied as a filter and returned no matches.
- **Low stock.** One manager dismissal reduced both users’ badges from 5 to 4 without a manual reload. The staff list showed 4 open alerts. The count endpoint returned HTTP 401 before login and after sign-out. [Decision 8](docs/decisions.md#decision-8--refresh-the-shared-low-stock-badge-after-a-dismissal) explains the refresh interval.
- **Category history.** A shared rename appeared once on each affected timeline, including an archived item. Staff could see the previous label, new label and manager’s email.

The hosted demo retains the QA category and two archived zero-stock test items alongside the seed data. The open-alert count returned to 3 after cleanup.

### Local production build and regression checks

The production build, TypeScript check, nine PostgreSQL tests and two-role browser suite passed. The browser suite covered item creation, staff receipt and note, access denial, category rename, mixed receipt import (two accepted, one rejected), export, alert dismissal and logout. The rejected issue test at 390px verified that type, quantity and source survived and focus returned to Quantity.

Additional Edge checks covered 320, 390, 768, 900, 1120 and 1280px, keyboard-only SKU lookup, focus indicators and visible text contrast. Separate rejection checks covered identical transfer locations and an adjustment that would leave negative stock.

## Stack

| Layer | Choice | Reason |
|---|---|---|
| UI and server | Next.js App Router, React and TypeScript | Server-rendered reads and form actions share one application and domain model. |
| Database | PostgreSQL, node-postgres and SQL views | Transactions and one row lock per item serialize competing outgoing movements. Signed views provide consistent balances. |
| Identity | Supabase Auth, expiring application sessions | Hosted identity verification and database roles keep authorization in the application. Local scrypt accounts support an offline demonstration. |
| Hosting | Supabase and Render Free Blueprint | The web tier runs a single Node process. |

## Goal checklist

The checklist combines local PostgreSQL and browser tests with the hosted checks above. Concurrency and database integrity tests ran locally.

| # | Goal | Status | Evidence |
|---|---|---|---|
| 1 | Accounts and roles | Done | Both roles signed into the production build. Staff received a 403 on a manager CSV operation. Both hosted identity logins were also verified. |
| 2 | Items | Done | Manager creation exercised through the browser. PostgreSQL tests cover edits, archive visibility, restoration and blocked archived movements. |
| 3 | Stock movements | Done | Tests cover all four kinds, signed adjustments and both transfer endpoints. Item history shows newest first, ordered by timestamp and ID. |
| 4 | Ledger | Done | Two simultaneous transfers of five units competed for six available units. One succeeded. Totals reconciled. Database triggers reject changes to history. |
| 5 | Assignments | Done | Two staff shared two locations. Revocation blocked a subsequent transfer and a manager could use an unassigned location. |
| 6 | Finding items | Done | SQL searches name and SKU, filters category, location, archive and global reorder status, sorts and counts matches. Tests exercise combined filters and page two. |
| 7 | CSV | Done | Valid rows on both sides of an invalid one committed. Browser verified the upload report and CSV download. Export includes item/location pairs with zero stock. |
| 8 | Dashboard | Done | Dashboard rendered for both roles. SQL supplies all four totals, two stock breakdowns and eight receipt/issue buckets. Integration checks reconcile movement count and receipt volume. |
| 9 | Timeline | Done | Creation, field changes, category rename and actor checked. Rename tests cover rollback and concurrent reassignment. A staff note appeared in the browser. PostgreSQL rejects historical updates. |
| 10 | Low stock | Done | Integration checks cover equality, dismissal, further issue, recovery and a fresh drop. The dashboard includes dismissed low items and navigation counts open alerts. |

## Time spent

About **10 h 04 min across two review and development windows** against a 12-hour estimate. The overnight commit span was 4 h 19 min (8 December 21:34 to 9 December 01:53 IST). The second window was about 5 h 45 min (roughly noon to 17:45 IST on 9 December). This estimate excludes earlier planning and the initial local build and may include breaks. See the [work log](docs/plan.md) for the commit evidence and limits of the estimate.

## Limitations and weakest part

The biggest operational risk is retrying a receipt import after a lost response. Valid rows commit independently. If a manager resends the whole file, successful receipts can be counted twice. When a report is available, retry only the rejected rows with the header.

- **CSV size and parsing.** Uploads are capped at 1 MB. An unmatched quote followed by another quoted row can make record boundaries ambiguous. Exports build the complete item-by-location file in memory.
- **Scale.** The catalog count and page can repeat ledger aggregation. Item history loads all entries, and a category rename writes one event per linked item. These costs have not been benchmarked at warehouse scale.
- **Reporting.** Dashboard days and weeks use UTC. Category and location totals combine raw quantities in different units. They describe activity and stock distribution, not a common physical measure.
- **Refresh and access.** A visible tab checks the alert count every 15 seconds. Replacing one alert with another can leave the count unchanged. Staff can view stock and exports across locations. Assignments restrict movement writes.
- **Demo environment.** Both accounts are shared. Changes persist, and a free-tier cold start can delay sign-in. Physical mobile devices and screen readers were outside the browser checks.

## With another twelve hours

| Time | Work | How I would verify it |
|---|---|---|
| 4 h | Give each receipt import a retry identifier and persist each row outcome alongside its movement. | Simulate a dropped response, retry the same batch and verify each accepted receipt affects stock once. Check that a deliberate new delivery still works. |
| 3 h | Profile the catalog, alert count and dashboard at 100× ledger volume. Tune the most expensive queries while keeping balances derived. | Compare execution plans and timings, then reconcile quantities and rerun the competing transfer test. |
| 3 h | Page movement and audit histories by timestamp and ID, and stream the stock export. | Check equal timestamps across page boundaries, concurrent inserts and zero-stock item/location pairs. |
| 2 h | Test movement correction and mixed CSV results with a screen reader and a physical phone. | Complete a rejected issue and retry using keyboard or touch, and confirm the error and success feedback are announced. |

## Supporting documents

[Plan](docs/plan.md) · [Architecture](docs/architecture.md) · [Schema](docs/schema.md) · [Decisions](docs/decisions.md) · [AI prompts and corrections](docs/ai-prompts.md)
