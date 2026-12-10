# Plan and work log

## Estimate and elapsed time

The original estimate was 12 hours across three sessions. The work crossed session boundaries, so the last column records outcomes rather than untracked task durations.

| Planned session | Estimate | Work completed |
|---|---:|---|
| Foundation | 4 h | Local setup, PostgreSQL ledger, history and access control were reviewed overnight. |
| Daily operations | 4 h | Inventory, movements, assignments and alerts were reviewed overnight. The afternoon review exposed filter, badge and movement retry issues. |
| Reporting and handoff | 4 h | Dashboard, CSV and browser checks were covered overnight. Later work included CSV recovery, hosted checks and documentation. |

### Recorded windows

The work was reviewed in two longer windows. All times below are IST (UTC+05:30), December 2026.

| Window | Evidence | Elapsed |
|---|---|---:|
| 8 Dec 21:34 to 9 Dec 01:53 | First and last overnight commits, 21:34:19 to 01:53:39 | 4 h 19 min |
| 9 Dec around noon to 17:45 | Estimated start through the documentation review. The first afternoon commit was at 14:53 and the latest code commit was at 17:03. | About 5 h 45 min |
| Combined | Two windows, excluding the overnight gap | About 10 h 04 min |

The first five commits organized existing local code by feature. Each commit was created after the relevant checks. The two windows exclude earlier planning and the initial local build and may include breaks. The noon start is approximate. Git establishes checkpoint times, so exact hands-on time per task is unavailable.

## Checkpoints and dependencies

| Date and time | Commit | What was reviewed or changed |
|---|---|---|
| 8 Dec 21:34 | `956aee5` | Local PostgreSQL bootstrap and project configuration gave the tests a repeatable starting point. |
| 8 Dec 22:35 | `d1ccaf2` | Ledger, item history and concurrency checks came first because the catalog, dashboard and alerts depend on the same balances. |
| 8 Dec 23:34 | `d977424` | Sign-in and server-side permissions established who could write at each location. |
| 9 Dec 00:49 | `69519e9` | The inventory, movement screens, dashboard and alerts exposed those rules to both roles. |
| 9 Dec 01:53 | `5b41752` | CSV handlers reused the validated item and movement functions. The production build and browser flows exercised the pieces together. |
| 9 Dec 14:53 | `a7cf104` | Mixed files exposed quoting and line-number errors. A second browser session exposed stale alert counts. |
| 9 Dec 15:59 | `72a0290` | Oversized filter IDs and missing shared rename events needed server fixes. Hosted checks exercised both. |
| 9 Dec 17:03 | `b8b40a4` | The interface separated local and global stock, surfaced open alerts and preserved rejected movements. A mobile regression test covers the failed issue. |

## Scope and trade-offs

The extra work went into failure cases that a successful receipt did not exercise. A rejected issue could reset to Receipt, making a retry risky. That took priority over optional barcode entry or purchasing suggestions. I kept one web service and one database, deferred paginating long histories and left large-file processing for a measured performance pass. The [submission](../SUBMISSION.md) outlines the next twelve hours.
