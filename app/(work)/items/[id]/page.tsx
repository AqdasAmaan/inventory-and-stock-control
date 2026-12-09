import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActor } from "@/lib/auth";
import { pool } from "@/lib/db";
import { lists } from "@/lib/queries";
import { Form } from "@/app/ui";
import { MovementForm } from "@/app/movement-form";
import { StockStatus, fmt } from "@/app/stock";
import { ItemForm } from "@/app/fields";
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
      <Link className="back" href="/items">
        ← Inventory
      </Link>
      <header className="item-heading">
        <div>
          <h1>{item.name}</h1>
          <div className="metadata">
            {item.sku} · {item.category}
          </div>
          {item.description && <p className="muted">{item.description}</p>}
        </div>
        <StockStatus item={item} />
      </header>
      <div className={item.archived ? "" : "grid detail-grid"}>
        <section className="panel">
          <div className="global-stock">
            <div>
              <small>All locations</small>
              <strong>
                {fmt(item.total)} {item.unit} on hand
              </strong>
            </div>
            <div>
              <small>Reorder level</small>
              <strong>
                {fmt(item.reorder_level)} {item.unit}
              </strong>
            </div>
          </div>
          <h2>Stock by location</h2>
          {balances.rows.map((r) => (
            <div className="balance" key={r.name}>
              {r.name}
              <b>
                {fmt(r.qty)} {item.unit}
              </b>
            </div>
          ))}
          {!balances.rowCount && <p className="muted">No locations yet.</p>}
        </section>
        {!item.archived && (
          <section className="panel">
            <h2>Record movement</h2>
            <MovementForm
              key={id}
              item={{
                id: item.id,
                name: item.name,
                sku: item.sku,
                unit: item.unit,
              }}
              locations={lookups.permitted}
              manager={actor.role === "manager"}
            />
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
      <section className="panel history">
        <h2>Movement history</h2>
        <table aria-label="Movement history">
          <thead>
            <tr>
              {[
                "When (UTC)",
                "Movement",
                "Quantity",
                "Location",
                "Recorded by",
                "Reason",
              ].map((x) => (
                <th scope="col" key={x}>
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {movements.rows.map((r) => (
              <tr key={r.id}>
                <td data-label="When (UTC)">
                  <time dateTime={r.at.toISOString()}>
                    {r.at.toISOString().slice(0, 19).replace("T", " ")}
                  </time>
                </td>
                <td data-label="Movement">
                  <span className={"pill kind " + r.kind}>{r.kind}</span>
                </td>
                <td data-label="Quantity">
                  <strong>
                    {r.kind === "issue"
                      ? "−"
                      : r.kind === "receipt" ||
                          (r.kind === "adjustment" && Number(r.quantity) > 0)
                        ? "+"
                        : ""}
                    {fmt(r.quantity)} {item.unit}
                  </strong>
                </td>
                <td data-label="Location">
                  {r.location}
                  {r.destination && " → " + r.destination}
                </td>
                <td data-label="Recorded by">{r.email}</td>
                <td data-label="Reason">{r.reason || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!movements.rowCount && <p className="empty">No movements yet.</p>}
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
