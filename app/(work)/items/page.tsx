import Link from "next/link";
import { lists, catalog } from "@/lib/queries";
import { requireActor } from "@/lib/auth";
import { ItemForm, Options } from "@/app/fields";
export default async function Items({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const actor = await requireActor(),
    p = await searchParams;
  const [{ categories, locations }, { rows, page, total }] = await Promise.all([
    lists(actor),
    catalog(p),
  ]);
  const href = (n: number) =>
    "/items?" + new URLSearchParams({ ...p, page: String(n) });
  return (
    <>
      <header>
        <h1>Inventory</h1>
        <span>{total} matching items</span>
      </header>
      {actor.role === "manager" && (
        <details className="panel">
          <summary>Create item</summary>
          <ItemForm categories={categories} />
        </details>
      )}
      <section className="panel">
        <form className="fields filters">
          <label>
            Search
            <input name="q" defaultValue={p.q} placeholder="Name or SKU" />
          </label>
          <label>
            Category
            <select name="category" defaultValue={p.category}>
              <option value="">All categories</option>
              <Options rows={categories} />
            </select>
          </label>
          <label>
            Location
            <select name="location" defaultValue={p.location}>
              <option value="">All locations</option>
              <Options rows={locations} />
            </select>
          </label>
          <label>
            Status
            <select name="status" defaultValue={p.status}>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
              <option value="all">All statuses</option>
            </select>
          </label>
          <label>
            Stock
            <select name="low" defaultValue={p.low}>
              <option value="">Any level</option>
              <option value="1">At or below reorder</option>
            </select>
          </label>
          <label>
            Sort by
            <select name="sort" defaultValue={p.sort}>
              <option value="name">Name</option>
              <option value="stock">On hand</option>
              <option value="reorder">Reorder level</option>
            </select>
          </label>
          <label>
            Direction
            <select name="dir" defaultValue={p.dir}>
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
          </label>
          <button>Apply filters</button>
        </form>
      </section>
      <section className="panel scroll">
        <table>
          <thead>
            <tr>
              {["Item", "SKU", "Category", "On hand", "Reorder", "Status"].map(
                (x) => (
                  <th key={x}>{x}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={"/items/" + r.id}>{r.name}</Link>
                </td>
                <td>{r.sku}</td>
                <td>{r.category}</td>
                <td>
                  {Number(r.on_hand)} {r.unit}
                </td>
                <td>{Number(r.reorder_level)}</td>
                <td>
                  {r.archived
                    ? "Archived"
                    : Number(r.total) <= Number(r.reorder_level)
                      ? "Low stock"
                      : "Active"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p>No matching items.</p>}
        <div className="pager">
          {page > 1 && <Link href={href(page - 1)}>← Previous</Link>}
          <span>
            Page {page} of {Math.max(1, Math.ceil(total / 10))}
          </span>
          {page * 10 < total && <Link href={href(page + 1)}>Next →</Link>}
        </div>
      </section>
    </>
  );
}
