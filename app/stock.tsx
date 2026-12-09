import Link from "next/link";
import { pool } from "@/lib/db";
import { alertSQL } from "@/lib/queries";
import { Form } from "./ui";

export const fmt = (n: unknown) =>
  Number(n).toLocaleString("en-US", { maximumFractionDigits: 3 });

export function StockStatus({
  item,
}: {
  item: { archived: boolean; total: string; reorder_level: string };
}) {
  if (item.archived) return <span className="pill">Archived</span>;
  const low = Number(item.total) <= Number(item.reorder_level);
  return (
    <span className={low ? "pill warn" : "pill good"}>
      {low
        ? Number(item.total) === 0
          ? "Out of stock"
          : "Low stock"
        : "In stock"}
    </span>
  );
}

export async function openAlerts(limit?: number) {
  const { rows } = await pool.query(
    alertSQL + " order by c.total-c.reorder_level,c.name,c.id limit $1",
    [limit ?? null],
  );
  return rows;
}

export function AlertRows({
  rows,
  dismissible = false,
}: {
  rows: Awaited<ReturnType<typeof openAlerts>>;
  dismissible?: boolean;
}) {
  if (!rows.length)
    return <p className="empty">All caught up. No open alerts.</p>;
  return (
    <ul className="alerts">
      {rows.map((r) => (
        <li key={r.id} className="balance">
          <div className="alert-name">
            <Link href={"/items/" + r.id}>{r.name}</Link>
            <small>{r.sku}</small>
          </div>
          <div className="alert-level">
            <strong>
              {fmt(r.total)} {r.unit} on hand
            </strong>
            <small>Reorder at {fmt(r.reorder_level)}</small>
          </div>
          <StockStatus item={r} />
          {dismissible && (
            <Form op="dismiss" label="Dismiss">
              <input type="hidden" name="id" value={r.id} />
            </Form>
          )}
        </li>
      ))}
    </ul>
  );
}
