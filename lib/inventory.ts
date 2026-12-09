import type { PoolClient } from "pg";
import {
  transaction,
  manager,
  required,
  decimal,
  InputError,
  type Actor,
} from "./db";
export type Fields = Record<string, string>;
const attributes = [
  "sku",
  "name",
  "description",
  "unit",
  "reorder_level",
  "category_id",
] as const;

async function locked(db: PoolClient, id: number) {
  const row =
    // Serialize writes while allowing audit inserts to reference the item.
    (await db.query("select * from items where id=$1 for no key update", [id]))
      .rows[0];
  if (!row) throw new InputError("Item does not exist.");
  return row;
}
async function clearRecovered(db: PoolClient, id: number) {
  await db.query(
    "delete from dismissals where item_id=$1 and exists(select 1 from catalog where id=$1 and total>reorder_level)",
    [id],
  );
}
export async function renameCategory(actor: Actor, id: number, name: string) {
  manager(actor);
  const next = required(name, "Category name");
  await transaction(async (db) => {
    // Also blocks new item references until the audit batch is complete.
    const {
      rows: [category],
    } = await db.query("select name from categories where id=$1 for update", [
      id,
    ]);
    if (!category) throw new InputError("Category does not exist.");
    if (category.name === next) return;
    await db.query("update categories set name=$1 where id=$2", [next, id]);
    await db.query(
      `insert into events(item_id, actor_id, kind, field, old_value, new_value, at)
       select id, $2, 'changed', 'category_name', $3, $4, statement_timestamp()
       from items where category_id=$1`,
      [id, actor.id, category.name, next],
    );
  });
}

export async function saveItem(actor: Actor, f: Fields, id?: number) {
  manager(actor);
  const values = attributes.map((k) =>
    k === "description"
      ? (f[k] ?? "").trim()
      : k === "reorder_level"
        ? decimal(f[k], "Reorder level")
        : required(f[k], k),
  );
  return transaction(async (db) => {
    const old = id ? await locked(db, id) : null;
    // Keep both labels stable while moving an item between categories.
    const categoryNames = new Map<number, string>();
    if (old && old.category_id !== Number(f.category_id)) {
      const { rows } = await db.query(
        "select id,name from categories where id=any($1::int[]) order by id for share",
        [[old.category_id, f.category_id]],
      );
      for (const row of rows) categoryNames.set(row.id, row.name);
    }
    const sql = old
      ? "update items set sku=$1,name=$2,description=$3,unit=$4,reorder_level=$5,category_id=$6 where id=$7 returning *"
      : "insert into items(sku,name,description,unit,reorder_level,category_id) values($1,$2,$3,$4,$5,$6) returning *";
    const item = (await db.query(sql, old ? [...values, id] : values)).rows[0];
    if (!old)
      await db.query(
        "insert into events(item_id,actor_id,kind) values($1,$2,'created')",
        [item.id, actor.id],
      );
    else
      for (const k of attributes) {
        if (old[k] === item[k]) continue;
        let before = String(old[k]),
          after = String(item[k]);
        if (k === "category_id") {
          before = categoryNames.get(old[k])!;
          after = categoryNames.get(item[k])!;
        }
        await db.query(
          "insert into events(item_id,actor_id,kind,field,old_value,new_value) values($1,$2,'changed',$3,$4,$5)",
          [
            item.id,
            actor.id,
            k === "category_id" ? "category" : k,
            before,
            after,
          ],
        );
      }
    await clearRecovered(db, item.id);
    return item.id as number;
  });
}
export async function archiveItem(actor: Actor, id: number, value: boolean) {
  manager(actor);
  await transaction(async (db) => {
    const old = await locked(db, id);
    if (old.archived === value) return;
    await db.query("update items set archived=$2 where id=$1", [id, value]);
    await db.query(
      "insert into events(item_id,actor_id,kind,field,old_value,new_value) values($1,$2,'changed','archived',$3,$4)",
      [id, actor.id, String(old.archived), String(value)],
    );
  });
}
export async function move(actor: Actor, id: number, f: Fields) {
  const kind = required(f.kind, "Movement kind"),
    qty = decimal(f.quantity, "Quantity");
  if (!["receipt", "issue", "transfer", "adjustment"].includes(kind))
    throw new InputError("Unknown movement kind.");
  if (kind === "adjustment") manager(actor);
  if (Number(qty) === 0 || (kind !== "adjustment" && Number(qty) < 0))
    throw new InputError(
      "Enter a positive quantity, or a signed nonzero adjustment.",
    );
  const reason =
    kind === "adjustment" ? required(f.reason, "Adjustment reason") : "";
  const source = Number(required(f.location_id, "Location"));
  const dest =
    kind === "transfer"
      ? Number(required(f.destination_id, "Destination"))
      : null;
  if (source === dest) throw new InputError("Choose two different locations.");
  await transaction(async (db) => {
    if ((await locked(db, id)).archived)
      throw new InputError("Archived items cannot receive movements.");
    const ids = dest === null ? [source] : [source, dest];
    if (actor.role === "staff") {
      const permitted = await db.query(
        "select location_id from assignments where account_id=$1 and location_id=any($2::int[]) for share",
        [actor.id, ids],
      );
      if (permitted.rowCount !== ids.length)
        throw new InputError(
          "You must be assigned to every location in this movement.",
        );
    }
    const delta = kind === "issue" || kind === "transfer" ? "-" + qty : qty;
    const check = await db.query(
      "select coalesce((select qty from balances where item_id=$1 and location_id=$2),0)+$3::numeric < 0 as negative",
      [id, source, delta],
    );
    if (check.rows[0].negative)
      throw new InputError("Insufficient stock at this location.");
    await db.query(
      "insert into movements(item_id,kind,quantity,location_id,destination_id,actor_id,reason) values($1,$2,$3,$4,$5,$6,$7)",
      [id, kind, qty, source, dest, actor.id, reason],
    );
    await clearRecovered(db, id);
  });
}
export async function dismiss(actor: Actor, id: number) {
  manager(actor);
  await transaction(async (db) => {
    await locked(db, id);
    await db.query(
      "insert into dismissals(item_id,actor_id) select id,$2 from catalog where id=$1 and total<=reorder_level on conflict do nothing",
      [id, actor.id],
    );
  });
}
