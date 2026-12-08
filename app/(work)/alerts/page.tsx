import Link from "next/link";
import { requireActor } from "@/lib/auth";
import { pool } from "@/lib/db";
import { alertSQL } from "@/lib/queries";
import { Form } from "@/app/ui";
export default async function Alerts() {
  const actor = await requireActor(),
    rows = (
      await pool.query(alertSQL + " order by c.total-c.reorder_level,c.name")
    ).rows;
  return (
    <>
      <header>
        <h1>Low-stock alerts</h1>
        <span>{rows.length} open</span>
      </header>
      <section className="panel">
        {rows.length === 0 && <p>All caught up. No open alerts.</p>}
        {rows.map((r) => (
          <div className="balance" key={r.id}>
            <div>
              <Link href={"/items/" + r.id}>{r.name}</Link>
              <small>
                {r.sku} · {Number(r.total)} {r.unit} on hand · reorder at{" "}
                {Number(r.reorder_level)}
              </small>
            </div>
            {actor.role === "manager" && (
              <Form op="dismiss" label="Dismiss">
                <input type="hidden" name="id" value={r.id} />
              </Form>
            )}
          </div>
        ))}
      </section>
    </>
  );
}
