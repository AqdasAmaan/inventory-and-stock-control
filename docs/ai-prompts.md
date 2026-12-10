# AI prompts and verification

Development and verification prompts are grouped by task in chronological order. This log includes excerpts and omits administrative exchanges and requests excluded from logging. The entries describe the results at each stage. The [submission](../SUBMISSION.md) summarizes the final checks.

## Plan the work within 12 hours

### Prompt

> Read the readme.md, submission.md and the markdowns in docs, and prepare a plan for creating this project within 3 days or 12 hours of worktime

### Outcome

A three-session plan with four hours each for the foundation, daily stock operations, and reporting and handoff. When Codex asked which stack I could build and debug fastest, my initial choice was React, Express and PostgreSQL.

I kept the three-session plan as an estimate and reopened the stack choice before implementation. The item page gave me a concrete way to compare the two approaches.

## Choose the application stack

### Prompt

> If Next.js is going to be better and more organized then use that

### Outcome

With Next.js App Router, the item page could read balances from PostgreSQL on the server. Its movement form and the CSV receipt handler could both call the same stock function.

I switched from a separate React frontend and Express backend to one Next.js app. I kept PostgreSQL and used plain SQL through `pg` so I could follow the lock, balance check and ledger insert in one transaction. This also left one web service to deploy. See Decision 7 in [decisions.md](decisions.md).

## Check all ten goals before building

### Prompt

> Recheck whether all the 10 goals specified in the readme.md are covered and completed

### Outcome

All ten goals appeared in the plan. The repository still contained the brief and templates at that point, so the review established what I would need to verify during the build.

I made two acceptance checks explicit. Archiving must remove an item from everyday lists while preserving its history. Location assignment must work in both directions: one staff member can cover several locations, and several staff members can share one location.

## Approve the revised plan and record decisions

### Prompt

> Alright then! We'll go with the revised plan then! Continue building it, while recording each decision for the choices that were made with specific reasons, what choices were available or considered, what was chosen, what was rejected and why, exactly as mentioned in decisions.md
>
> Also keep a track of everything that's happening and needs to be recorded in their designated file in docs.
> 
> Start implementing the revised plan

### Outcome

The build produced the ledger and item history, sign-in and location permissions, the inventory screens and dashboard, and CSV import and export. Database tests covered the stock rules, and a browser check exercised the manager and staff workflows.

I approved the revised plan. During implementation, the CSV parser was changed to return plain arrays so the result matched its TypeScript type. The browser check also needed a navigation wait and a more specific button selector.

## Deploy the database, authentication and web app

### Prompt

> I've added the .env.hosted.local file with the supabase credentials for both framework and server api type connections
>

### Outcome

The deployment used Supabase for PostgreSQL and sign-in, and one Render service for Next.js. The web service uses the publishable Auth key. The service-role key is used by the setup script to provision the demo accounts.

The Auth credentials were enough to sign users in. Database setup also needed a PostgreSQL connection string in `DATABASE_URL`. After configuring the Supabase session-pooler connection, the hosted seed produced 13 items, three locations and 33 movements.

## Check the finished application against the ten goals

### Prompt

> Perform a check against the 10 goals in the brief and see whether it accomplishes them as intended, and report anything that requires attention

### Outcome

The local production build, five PostgreSQL integration scenarios and the two-role browser check passed. Additional checks used a disposable database and two browser sessions. They exposed cases outside the existing suite.

- **Goal 7 — CSV imports.** One stray quote in a middle row caused both upload endpoints to reject the entire file. Neither valid neighboring item was saved. In a separate import, a blank line shifted a reported failure from spreadsheet row 4 to row 3. A negative reorder level produced only “Invalid field value.”
- **Goal 10 — low-stock alerts.** After a manager dismissed one of three alerts, the staff session showed two open alerts on the list and three in the navigation badge. Reloading synchronized the counts. The dismissal and recovery rule itself passed.
- **Goal 6 — finding items.** Normal filters worked. A category ID of 2147483648 in the query string caused HTTP 500. The list also displayed location-specific quantities beside a global reorder status without explaining the difference.
- **Goal 9 — history.** Direct item edits preserved the old and new values. Renaming a category through Settings changed the displayed label on the associated item without adding a timeline event.

## Fix CSV imports and alert counts

### Prompt

> Check the files csv.ts and db.ts for changes to fix the issue with CSV import handling due to malformed quotes, blank lines and negative reorder level
>
> And also update the workspace layout so that the shared navigation layout gets updated when alerts are dismissed

### Outcome

The importer reports the starting line of each record, skips blank lines without shifting subsequent row numbers and isolates malformed quotes while retaining valid multiline fields. A negative reorder level now gets a field-specific error. The workspace checks the server count on navigation, when a tab becomes visible and every 15 seconds while visible. A changed count refreshes the shared layout and current view together.

All six PostgreSQL tests and the production build passed. The two-session browser check verified that after a manager dismissed an alert, staff navigating to the alerts page saw the updated count in both the list and the badge.

## Validate inventory filters and review category history

### Prompt

> Validate filter IDs before querying PostgreSQL and clarify whether shared category renames should appear in item history.

### Outcome

The catalog accepts category and location IDs from 1 through 2147483647. Invalid parameters fall back to the corresponding All option. TypeScript and all seven PostgreSQL tests passed, including the boundary and overflow cases.

An item reassignment changes its category ID and already records the previous and new categories. A shared rename changes the label for every linked item. The brief explicitly requires item field changes. For a full record of visible labels, a shared rename could appear as a distinct category rename event with the original label, new label, actor and time. This review left rename behavior unchanged.

## Compare category history designs

### Prompt

> List the different approaches that can be used to resolve the Shared Category Rename issue with a comparative cost of how it'd affect the rest of the system

> I'll choose Approach A

### Outcome

I chose a bulk insert into the existing item history. Separate category events and versioned categories would reduce the number of writes per rename but require historical membership tracking. Decision 9 explains the trade-off for a small distributor.

## Verify the updated features on Render

### Prompt

> check whether the latest deploy works for all the updated features or not

### Outcome

Live checks passed on `72a0290`. The item import accepted lines 3 and 9, skipped blank lines, preserved a quoted multiline field as one record, and reported quoting errors on lines 5 and 8 and a negative reorder level on line 7. The receipt importer rejected malformed quoting and a negative quantity. Invalid filter IDs were ignored, while the maximum PostgreSQL integer applied as a filter.

After the manager dismissed a test alert, both navigation counts fell from 5 to 4 without a manual reload. Staff could see one rename event with both category names and the manager's email on each test item, including the archived one. Both items are now archived, leaving the original 3 open alerts. The QA category and audit records remain. The count endpoint returned 401 before login and after sign-out.

## Improve the warehouse workflows

### Prompt

> Improve the UI and UX. Implement the changes in the current Next.js project rather than rebuilding it. Aim for a clean, compact inventory workspace that a warehouse employee can scan quickly and a hiring reviewer can understand without a walkthrough.
>
> First, inspect the app and its current styles. Walk through the manager and staff flows using the local demo accounts. Identify the three biggest usability issues you can observe, then fix those first.
>
> Focus on these workflows:
> - Dashboard and alerts: Make it easy to spot which items need action and get to the relevant item. Use a clear visual hierarchy and pair status colors with text.
> - Inventory and item details: Make SKU search and location filters easy to find and clear. Distinguish global stock from location-specific stock and put the reorder level next to the balance it applies to. Keep movement history easy to scan.
> - Movement entry: Make the selected item, movement type, quantity, and relevant locations clear before submission. Show errors next to the field they apply to where possible, and preserve entered values after a failed submission.
> - CSV import: Make the result easy to understand. Clearly distinguish accepted and rejected rows and show the existing row-level errors so a manager can correct the file.
>
> Use a restrained visual style: consistent typography and spacing, one accent color, readable tables, and clear primary actions. Avoid decorative gradients, oversized dashboard cards, and unnecessary animation. Check keyboard navigation, visible focus, contrast, and narrow-screen layouts. Keep useful empty, error, and success states.
>
> Preserve the assignment’s requirements, stock rules, role permissions, database schema, and API behavior. Reuse existing components and CSS where possible. Don’t add features, dependencies, or mock data just for the redesign. Don’t edit the submission docs, commit, push, or deploy.
>
> Verify the changes locally at desktop and mobile widths. Run the production build and the existing browser suite, including manager and staff flows and mixed valid/invalid CSV import. End with a short summary of what changed, which checks passed, and anything you couldn’t verify.

### Outcome

The first pass separated local and global quantities and added item links to the overview. The browser suite passed, but an extra rejected issue still changed the selected movement back to Receipt. Explicit dispatch of the server action fixed the reset. The suite now checks that an insufficient-stock error keeps the issue, quantity and source at 390px and focuses Quantity. It also checks both CSV result counts and the rejected row’s message. See the [movement form](../app/movement-form.tsx) and [browser regression checks](../scripts/browser-check.ts).
