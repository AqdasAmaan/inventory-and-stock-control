import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActor } from "@/lib/auth";
import { pool } from "@/lib/db";
import { lists } from "@/lib/queries";
import { Form } from "@/app/ui";
import { ItemForm, Options } from "@/app/fields";
export default async function Detail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireActor(),
    { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const [items, lookups, movements, events, balances] = await Promise.all([
    pool.query("select * from catalog where id=$1", [id]),
    lists(actor),
    pool.query(
      "select m.*,l.name as location,d.name as destination,a.email from movements m join locations l on l.id=m.location_id left join locations d on d.id=m.destination_id join accounts a on a.id=m.actor_id where item_id=$1 order by at desc,m.id desc",
      [id],
    ),
    pool.query(
      "select e.*,a.email from events e join accounts a on a.id=e.actor_id where item_id=$1 order by at desc,e.id desc",
      [id],
    ),
    pool.query(
      "select l.name,coalesce(b.qty,0) qty from locations l left join balances b on l.id=b.location_id and b.item_id=$1 order by l.name",
      [id],
    ),
  ]);
  const item = items.rows[0];
  if (!item) notFound();
  const hidden = <input type="hidden" name="id" value={id} />;
  return (
    <>
      <Link href="/items">← Inventory</Link>
      <header>
        <div>
          <small>
            {item.sku} · {item.category}
          </small>
          <h1>{item.name}</h1>
        </div>
        <strong>
          {Number(item.total)} {item.unit} on hand
        </strong>
      </header>
      <p>
        {item.description} · Reorder at {Number(item.reorder_level)} ·{" "}
        {item.archived ? "Archived" : "Active"}
      </p>
      <div className="grid">
        <section className="panel">
          <h2>Stock by location</h2>
          {balances.rows.map((r) => (
            <div className="balance" key={r.name}>
              {r.name}
              <b>{Number(r.qty)}</b>
            </div>
          ))}
        </section>
        {!item.archived && (
          <section className="panel">
            <h2>Record movement</h2>
            <Form op="move" label="Record movement">
              {hidden}
              <div className="fields">
                <label>
                  Kind
                  <select name="kind">
                    {[
                      "receipt",
                      "issue",
                      "transfer",
                      ...(actor.role === "manager" ? ["adjustment"] : []),
                    ].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Quantity
                  <input name="quantity" type="number" step=".001" required />
                </label>
                <label>
                  Location
                  <select name="location_id" required>
                    <Options rows={lookups.permitted} />
                  </select>
                </label>
                <label>
                  Transfer destination
                  <select name="destination_id">
                    <option value="">Choose for transfer</option>
                    <Options rows={lookups.permitted} />
                  </select>
                </label>
                {actor.role === "manager" && (
                  <label>
                    Adjustment reason
                    <input name="reason" />
                  </label>
                )}
              </div>
            </Form>
          </section>
        )}
      </div>
      {actor.role === "manager" && (
        <details className="panel">
          <summary>Manage item</summary>
          <ItemForm categories={lookups.categories} item={item} />
          <hr />
          <Form
            op="archive"
            label={item.archived ? "Restore item" : "Archive item"}
          >
            {hidden}
            <input type="hidden" name="value" value={String(!item.archived)} />
          </Form>
        </details>
      )}
      <section className="panel scroll">
        <h2>Movement history</h2>
        <table>
          <thead>
            <tr>
              {[
                "When (UTC)",
                "Kind",
                "Quantity",
                "Location",
                "Recorded by",
                "Reason",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {movements.rows.map((r) => (
              <tr key={r.id}>
                <td>{r.at.toISOString().slice(0, 19).replace("T", " ")}</td>
                <td>{r.kind}</td>
                <td>{Number(r.quantity)}</td>
                <td>
                  {r.location}
                  {r.destination && " → " + r.destination}
                </td>
                <td>{r.email}</td>
                <td>{r.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!movements.rowCount && <p>No movements yet.</p>}
      </section>
      <section className="panel">
        <h2>Item timeline</h2>
        <Form op="note" label="Add note">
          {hidden}
          <label>
            Note
            <input name="note" required />
          </label>
        </Form>
        {events.rows.map((e) => (
          <div key={e.id} className="event">
            <strong>
              {e.kind === "created"
                ? "Item created"
                : e.kind === "note"
                  ? e.new_value
                  : e.field === "category_name"
                    ? `Category renamed from “${e.old_value}” to “${e.new_value}”`
                    : `${e.field} changed from “${e.old_value}” to “${e.new_value}”`}
            </strong>
            <small>
              {e.email} · {e.at.toISOString().slice(0, 19).replace("T", " ")}{" "}
              UTC
            </small>
          </div>
        ))}
      </section>
    </>
  );
}
