import { requireActor } from "@/lib/auth";
import { pool } from "@/lib/db";
import { lists } from "@/lib/queries";
import { Form } from "@/app/ui";
import { Options } from "@/app/fields";
import { notFound } from "next/navigation";
export default async function Settings() {
  const actor = await requireActor();
  if (actor.role !== "manager") notFound();
  const [{ locations, categories }, accounts, assignments] = await Promise.all([
    lists(actor),
    pool.query(
      "select id,email as name from accounts where role='staff' order by email",
    ),
    pool.query(
      "select s.*,a.email,l.name from assignments s join accounts a on a.id=s.account_id join locations l on l.id=s.location_id order by a.email,l.name",
    ),
  ]);
  return (
    <>
      <header>
        <h1>Settings</h1>
      </header>
      <div className="grid">
        {[
          { op: "category", title: "Categories", rows: categories },
          { op: "location", title: "Locations", rows: locations },
        ].map((g) => (
          <section className="panel" key={g.op}>
            <h2>{g.title}</h2>
            <Form op={g.op} label="Add">
              <label>
                Name
                <input name="name" required />
              </label>
            </Form>
            {g.rows.map((r) => (
              <details key={r.id}>
                <summary>{r.name}</summary>
                <Form op={g.op} label="Rename">
                  <input type="hidden" name="id" value={r.id} />
                  <label>
                    Name
                    <input name="name" defaultValue={r.name} required />
                  </label>
                </Form>
              </details>
            ))}
          </section>
        ))}
      </div>
      <section className="panel">
        <h2>Staff assignments</h2>
        <Form op="assignment" label="Assign location">
          <div className="fields">
            <label>
              Staff
              <select name="account">
                <Options rows={accounts.rows} />
              </select>
            </label>
            <label>
              Location
              <select name="location_id">
                <Options rows={locations} />
              </select>
            </label>
          </div>
        </Form>
        {assignments.rows.map((a) => (
          <div className="balance" key={a.account_id + "-" + a.location_id}>
            <span>
              {a.email} · {a.name}
            </span>
            <Form op="assignment" label="Remove">
              <input type="hidden" name="value" value="remove" />
              <input type="hidden" name="account" value={a.account_id} />
              <input type="hidden" name="location_id" value={a.location_id} />
            </Form>
          </div>
        ))}
      </section>
    </>
  );
}
