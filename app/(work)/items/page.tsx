import Link from "next/link";
import { lists, catalog } from "@/lib/queries";
import { requireActor } from "@/lib/auth";
import { ItemForm, Options } from "@/app/fields";
import { StockStatus, fmt } from "@/app/stock";
import { Icon } from "@/app/icons";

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
  const location = locations.find(
    (l) =>
      typeof p.location === "string" &&
      /^\d+$/.test(p.location) &&
      l.id === Number(p.location),
  );
  const href = (n: number) =>
    "/items?" + new URLSearchParams({ ...p, page: String(n) });
  return (
    <>
      <div className="inventory-top">
        <header>
          <h1>Inventory</h1>
        </header>
        {actor.role === "manager" && (
          <details className="create">
            <summary className="button">
              <Icon name="plus" />
              Create item
            </summary>
            <div className="panel">
              <ItemForm categories={categories} />
            </div>
          </details>
        )}
      </div>
      <section className="panel catalog">
        <form className="filters" role="search" key={href(page)}>
          <div className="primary-filters">
            <label className="search">
              Search inventory
              <span>
                <Icon name="search" />
                <input
                  name="q"
                  type="search"
                  defaultValue={p.q}
                  placeholder="Search by SKU or name"
                />
              </span>
            </label>
            <label>
              Location
              <select name="location" defaultValue={location?.id ?? ""}>
                <option value="">All locations</option>
                <Options rows={locations} />
              </select>
            </label>
            <label>
              Category
              <select name="category" defaultValue={p.category}>
                <option value="">All categories</option>
                <Options rows={categories} />
              </select>
            </label>
          </div>
          <div className="more-filters">
            <label>
              Status
              <select name="status" defaultValue={p.status}>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
                <option value="all">All statuses</option>
              </select>
            </label>
            <label>
              Global stock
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
            <div className="filter-actions">
              <button>Apply filters</button>
              <a href="/items">Clear filters</a>
            </div>
          </div>
        </form>
        <div className="results">
          <strong>
            {total} matching {total === 1 ? "item" : "items"}
          </strong>
          <small>Reorder levels apply across all locations.</small>
        </div>
        {rows.length ? (
          <table aria-label="Inventory">
            <thead>
              <tr>
                <th scope="col">Item / SKU</th>
                <th scope="col">Category</th>
                {location && (
                  <th scope="col" className="num local">
                    {location.name}
                  </th>
                )}
                <th scope="col" className="num">
                  All locations
                </th>
                <th scope="col" className="num">
                  Reorder level
                </th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="identity">
                    <Link href={"/items/" + r.id}>{r.name}</Link>
                    <small>{r.sku}</small>
                  </td>
                  <td className="category">{r.category}</td>
                  {location && (
                    <td className="num local" data-label={location.name}>
                      {fmt(r.on_hand)} {r.unit}
                    </td>
                  )}
                  <td className="num" data-label="All locations">
                    <strong>
                      {fmt(r.total)} {r.unit}
                    </strong>
                  </td>
                  <td className="num" data-label="Reorder level">
                    {fmt(r.reorder_level)} {r.unit}
                  </td>
                  <td className="state">
                    <StockStatus item={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="empty">
            No matching items. Try a different SKU or clear the filters.
          </p>
        )}
        {total > 10 && (
          <div className="pager">
            {page > 1 && <Link href={href(page - 1)}>← Previous</Link>}
            <span>
              Page {page} of {Math.ceil(total / 10)}
            </span>
            {page * 10 < total && <Link href={href(page + 1)}>Next →</Link>}
          </div>
        )}
      </section>
    </>
  );
}
