import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import type { Actor } from "../lib/db";

let db: typeof import("../lib/db"),
  stock: typeof import("../lib/inventory"),
  csv: typeof import("../lib/csv"),
  queries: typeof import("../lib/queries");
let admin: Pool,
  created = false,
  manager: Actor,
  staff: Actor,
  location: number,
  destination: number,
  other: number,
  category: number;
const name = "stock_test_" + randomUUID().replaceAll("-", "");
const form = (sku: string) => ({
  sku,
  name: sku,
  description: "Fixture",
  unit: "each",
  category_id: String(category),
  reorder_level: "5",
});
before(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    "Tests create a disposable database on localhost only.",
  );
  admin = new Pool({ connectionString: url.href });
  await admin.query("create database " + name);
  created = true;
  url.pathname = "/" + name;
  process.env.DATABASE_URL = url.href;
  process.env.AUTH_MODE = "local";
  db = await import("../lib/db");
  stock = await import("../lib/inventory");
  csv = await import("../lib/csv");
  queries = await import("../lib/queries");
  await db.pool.query(await readFile("db/schema.sql", "utf8"));
  const actors = await db.pool.query(
    "insert into accounts(email,role) values('manager@test','manager'),('staff@test','staff') returning *",
  );
  [manager, staff] = actors.rows;
  category = (
    await db.pool.query(
      "insert into categories(name) values('Tools') returning id",
    )
  ).rows[0].id;
  [location, destination, other] = (
    await db.pool.query(
      "insert into locations(name) values('A'),('B'),('C') returning id",
    )
  ).rows.map((r) => r.id);
  await db.pool.query("insert into assignments values($1,$2),($1,$3)", [
    staff.id,
    location,
    destination,
  ]);
});
after(async () => {
  if (db) await db.pool.end();
  if (created) await admin.query("drop database " + name);
  if (admin) await admin.end();
});
const movement = (
  kind: string,
  quantity: string,
  source = location,
  dest = destination,
) => ({
  kind,
  quantity,
  location_id: String(source),
  destination_id: String(dest),
  reason: "",
});
test("assigned receipts and transfers conserve stock under concurrent writes", async () => {
  const id = await stock.saveItem(manager, form("Race"));
  await stock.move(staff, id, movement("receipt", "10"));
  await stock.move(staff, id, movement("transfer", "4"));
  const results = await Promise.allSettled([
    stock.move(staff, id, movement("transfer", "5")),
    stock.move(staff, id, movement("transfer", "5")),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const balances = await db.pool.query(
    "select qty from balances where item_id=$1 order by location_id",
    [id],
  );
  assert.deepEqual(
    balances.rows.map((r) => Number(r.qty)),
    [1, 9],
  );
  assert.equal(
    (await db.pool.query("select * from movements where item_id=$1", [id]))
      .rowCount,
    3,
  );
  await assert.rejects(
    stock.move(staff, id, movement("receipt", "2", other)),
    /assigned/,
  );
  await assert.rejects(
    stock.move(staff, id, movement("transfer", "1", location, other)),
    /assigned/,
  );
  await assert.rejects(
    stock.move(staff, id, movement("adjustment", "2")),
    /Manager/,
  );
  await assert.rejects(
    stock.move(manager, id, movement("adjustment", "2")),
    /reason/,
  );
  await assert.rejects(
    stock.move(manager, id, movement("transfer", "1", location, location)),
    /different/,
  );
  await stock.move(manager, id, {
    ...movement("adjustment", "-1"),
    reason: "Count correction",
  });
  await assert.rejects(
    db.pool.query("delete from movements where item_id=$1", [id]),
    /append-only/,
  );
});
test("archive, restore, audit and dismissal follow item state", async () => {
  const f = form("Audit"),
    id = await stock.saveItem(manager, f);
  const low = async () =>
    !!(
      await db.pool.query(
        "select 1 from (" + queries.alertSQL + ") q where id=$1",
        [id],
      )
    ).rowCount;
  await assert.rejects(stock.saveItem(staff, f), /Manager/);
  await stock.move(staff, id, movement("receipt", "5"));
  assert.equal(await low(), true);
  await stock.dismiss(manager, id);
  await stock.move(staff, id, movement("issue", "1"));
  assert.equal(await low(), false);
  await stock.move(staff, id, movement("receipt", "2"));
  assert.equal(await low(), false);
  await stock.move(staff, id, movement("issue", "1"));
  assert.equal(await low(), true);
  await stock.saveItem(manager, { ...f, name: "New name", unit: "box" }, id);
  const changes = (
    await db.pool.query(
      "select * from events where item_id=$1 and kind='changed' order by id",
      [id],
    )
  ).rows;
  assert.deepEqual(
    changes.map((r) => [r.field, r.old_value, r.new_value, r.actor_id]),
    [
      ["name", "Audit", "New name", manager.id],
      ["unit", "each", "box", manager.id],
    ],
  );
  await stock.archiveItem(manager, id, true);
  assert.equal((await queries.catalog({ q: "Audit" })).total, 0);
  await assert.rejects(
    stock.move(manager, id, movement("receipt", "1")),
    /Archived/,
  );
  assert.equal(
    (await queries.catalog({ status: "archived", q: "Audit" })).total,
    1,
  );
  await stock.archiveItem(manager, id, false);
  assert.equal((await queries.catalog({ q: "Audit" })).total, 1);
  await assert.rejects(
    db.pool.query("update events set new_value='changed' where item_id=$1", [
      id,
    ]),
    /append-only/,
  );
});
test("mixed CSV imports preserve good rows, location permissions and export zero pairs", async () => {
  const items = await csv.importCsv(
    manager,
    "items",
    'sku,name,description,unit,reorder_level,category\nBulk1,"Box, large",,box,2,Tools\nBulk1,Duplicate,,box,2,Tools\nBulk2,Gloves,,pair,3,Tools',
  );
  assert.deepEqual(
    items.map((r) => [r.row, r.ok]),
    [
      [2, true],
      [3, false],
      [4, true],
    ],
  );
  assert.match(items[1].detail, /already exists/);
  const receipts = await csv.importCsv(
    staff,
    "receipts",
    "sku,location,quantity\nBulk1,A,3\nBulk1,C,2\nBulk2,B,8",
  );
  assert.deepEqual(
    receipts.map((r) => r.ok),
    [true, false, true],
  );
  assert.match(receipts[1].detail, /assigned/);
  await assert.rejects(csv.importCsv(staff, "items", ""), /Manager/);
  const exported = await csv.exportStock();
  assert.match(exported, /"Bulk1","Box, large","C","box","0"/);
  const found = await queries.catalog({
    q: "bulk",
    location: String(destination),
    category: String(category),
    sort: "stock",
    dir: "desc",
  });
  assert.equal(found.total, 1);
  assert.equal(found.rows[0].sku, "Bulk2");
});
test("pagination, dashboard and time buckets agree with ledger", async () => {
  for (let i = 0; i < 12; i++) await stock.saveItem(manager, form("Paged" + i));
  const page = await queries.catalog({ q: "Paged", page: "2", low: "1" });
  assert.equal(page.total, 12);
  assert.equal(page.rows.length, 2);
  const d = await queries.dashboard();
  assert.equal(d.weeks.length, 8);
  const today = await db.pool.query(
    "select count(*) n from movements where at>=current_date",
  );
  assert.equal(d.metrics.today, today.rows[0].n);
  assert.equal(Number(d.weeks.at(-1)?.receipt), 28);
});

test("many-to-many assignments grant and revoke access at each endpoint", async () => {
  const second: Actor = (
    await db.pool.query(
      "insert into accounts(email,role) values('second@test','staff') returning *",
    )
  ).rows[0];
  await db.pool.query("insert into assignments values ($1,$2),($1,$3)", [
    second.id,
    location,
    destination,
  ]);
  const id = await stock.saveItem(manager, form("Assignments"));
  await stock.move(second, id, movement("receipt", "2"));
  await stock.move(staff, id, movement("transfer", "1"));
  await db.pool.query(
    "delete from assignments where account_id=$1 and location_id=$2",
    [second.id, destination],
  );
  await assert.rejects(
    stock.move(second, id, movement("transfer", "1")),
    /assigned/,
  );
  await stock.move(manager, id, movement("transfer", "1", location, other));
  const byLocation = await db.pool.query(
    "select location_id,qty from balances where item_id=$1 order by location_id",
    [id],
  );
  assert.deepEqual(
    byLocation.rows.map((r) => Number(r.qty)),
    [0, 1, 1],
  );
});

test("CSV reports physical rows and isolates broken quotes and negative reorder levels", async () => {
  const items = await csv.importCsv(
    manager,
    "items",
    [
      "sku,name,description,unit,reorder_level,category",
      'RowsA,A,"first line',
      'second ""quoted"" line",each,0,Tools',
      "",
      'B"bad,B,,each,2,Tools',
      "RowsC,C,,each,-1,Tools",
      'RowsD,D,"unclosed,each,2,Tools',
      "RowsE,E,,each,2,Tools",
    ].join("\r\n"),
  );
  assert.deepEqual(
    items.map((r) => [r.row, r.ok]),
    [
      [2, true],
      [5, false],
      [6, false],
      [7, false],
      [8, true],
    ],
  );
  assert.match(items[1].detail, /quot/i);
  assert.match(items[2].detail, /reorder level must be zero or greater/i);
  assert.match(items[3].detail, /quot/i);
  const receipts = await csv.importCsv(
    staff,
    "receipts",
    'sku,location,quantity\nRowsA,A,1\n\nB"bad,A,1\nRowsE,A,3',
  );
  assert.deepEqual(
    receipts.map((r) => [r.row, r.ok]),
    [
      [2, true],
      [4, false],
      [5, true],
    ],
  );
  assert.match(receipts[1].detail, /quot/i);
  const rows = await queries.catalog({ q: "Rows" });
  assert.deepEqual(
    rows.rows.map((r) => Number(r.total)),
    [1, 3],
  );
});
