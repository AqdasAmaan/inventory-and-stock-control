import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { pool, transaction } from "../lib/db";
import { passwordHash } from "../lib/identity";
async function main() {
  const authOnly = process.argv.includes("--auth-only");
  if (!authOnly && !process.env.DATABASE_URL)
    throw Error("Set DATABASE_URL before setup.");
  const users = [
    {
      email: "manager@stockroom.example",
      role: "manager",
      password: process.env.DEMO_MANAGER_PASSWORD,
    },
    {
      email: "staff@stockroom.example",
      role: "staff",
      password: process.env.DEMO_STAFF_PASSWORD,
    },
  ];
  if (users.some((u) => !u.password || u.password.length < 10))
    throw Error("Set both demo passwords to at least ten characters.");
  if (!authOnly) await pool.query(await readFile("db/schema.sql", "utf8"));
  const admin =
    process.env.AUTH_MODE === "local"
      ? null
      : createClient(
          (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL)!,
          (process.env.SUPABASE_SERVICE_ROLE_KEY ??
            process.env.SUPABASE_SECRET_KEY)!,
          { auth: { persistSession: false } },
        );
  if (authOnly && !admin)
    throw Error("Hosted authentication is required for --auth-only.");
  for (const u of users) {
    let provider: string | null = null;
    if (admin) {
      const url = (process.env.SUPABASE_URL ??
        process.env.NEXT_PUBLIC_SUPABASE_URL)!;
      const key = (process.env.SUPABASE_PUBLISHABLE_KEY ??
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!;
      const options = {
        auth: { persistSession: false, autoRefreshToken: false },
      };
      const signIn = () =>
        createClient(url, key, options).auth.signInWithPassword({
          email: u.email,
          password: u.password!,
        });
      let login = await signIn();
      if (!login.data.user) {
        const created = await admin.auth.admin.createUser({
          email: u.email,
          password: u.password!,
          email_confirm: true,
          app_metadata: { stockroom_demo: true },
        });
        if (created.error) throw created.error;
        login = await signIn();
      }
      if (login.error || !login.data.user?.app_metadata.stockroom_demo)
        throw Error(
          "Could not verify the dedicated demo identity for " + u.email,
        );
      provider = login.data.user.id;
    }
    if (!authOnly)
      await pool.query(
        "insert into accounts(email,role,provider_id,password_hash) values($1,$2,$3,$4) on conflict(email) do update set provider_id=excluded.provider_id,password_hash=excluded.password_hash",
        [u.email, u.role, provider, admin ? null : passwordHash(u.password!)],
      );
  }
  if (authOnly) {
    console.log(
      "Both dedicated Supabase demo accounts authenticated successfully.",
    );
    return;
  }
  await transaction(async (db) => {
    await db.query("select pg_advisory_xact_lock(877403)");
    if ((await db.query("select 1 from items limit 1")).rowCount) return;
    const categories = (
      await db.query(
        "insert into categories(name) values('Packaging'),('Workshop'),('Safety') returning id",
      )
    ).rows;
    const loc = (
      await db.query(
        "insert into locations(name) values('Main warehouse'),('Retail floor'),('Project depot') returning id",
      )
    ).rows;
    const manager = (
      await db.query(
        "select id from accounts where role='manager' order by id limit 1",
      )
    ).rows[0].id;
    await db.query(
      "insert into assignments select a.id,l.id from accounts a cross join locations l where a.role='staff' and l.id=any($1::int[])",
      [loc.slice(0, 2).map((l) => l.id)],
    );
    const names = [
      "Packing tape",
      "Shipping cartons",
      "Safety gloves",
      "Utility blades",
      "Cable ties",
      "Dust masks",
      "Stretch film",
      "Tool pouches",
      "Eye protection",
      "Bubble wrap",
      "Measuring tape",
      "Ear plugs",
      "Legacy labels",
    ];
    for (const [i, name] of names.entries()) {
      const c = i === 0 || i === 1 ? 0 : i % 3;
      const item = (
        await db.query(
          "insert into items(sku,name,description,unit,reorder_level,category_id) values($1,$2,$3,$4,$5,$6) returning id",
          [
            "ST-" + (1001 + i),
            name,
            name + " for daily operations.",
            i % 3 === 0 ? "roll" : "each",
            i % 4 === 0 ? 35 : 6,
            categories[c].id,
          ],
        )
      ).rows[0].id;
      await db.query(
        "insert into events(item_id,actor_id,kind,at) values($1,$2,'created',now()-interval '8 weeks')",
        [item, manager],
      );
      await db.query(
        "insert into movements(item_id,actor_id,kind,quantity,location_id,at) values($1,$2,'receipt',$3,$4,now()-$5::int*interval '1 week')",
        [item, manager, 22 + i * 2, loc[0].id, i % 8],
      );
      await db.query(
        "insert into movements(item_id,actor_id,kind,quantity,location_id,at) values($1,$2,'issue',3,$3,now()-$4::int*interval '1 week')",
        [item, manager, loc[0].id, i % 8],
      );
      if (i % 2 === 0)
        await db.query(
          "insert into movements(item_id,actor_id,kind,quantity,location_id,destination_id) values($1,$2,'transfer',4,$3,$4)",
          [item, manager, loc[0].id, loc[1].id],
        );
      if (i === 12) {
        await db.query("update items set archived=true where id=$1", [item]);
        await db.query(
          "insert into events(item_id,actor_id,kind,field,old_value,new_value) values($1,$2,'changed','archived','false','true')",
          [item, manager],
        );
      }
    }
  });
  console.log("Schema, demo accounts and inventory are ready.");
}
main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
