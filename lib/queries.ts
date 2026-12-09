import { pool, type Actor } from "./db";
export async function lists(actor: Actor) {
  const [categories, locations, permitted] = await Promise.all([
    pool.query("select * from categories order by name"),
    pool.query("select * from locations order by name"),
    pool.query(
      "select l.* from locations l where $1='manager' or exists(select 1 from assignments where location_id=l.id and account_id=$2) order by name",
      [actor.role, actor.id],
    ),
  ]);
  return {
    categories: categories.rows,
    locations: locations.rows,
    permitted: permitted.rows,
  };
}
export const alertSQL =
  "select c.* from catalog c left join dismissals d on d.item_id=c.id where c.archived=false and c.total<=c.reorder_level and d.item_id is null";
export async function openAlertCount(): Promise<number> {
  const result = await pool.query(
    "select count(*)::int as count from (" + alertSQL + ") a",
  );
  return result.rows[0].count;
}
// Category and location keys are positive PostgreSQL integers. Treat malformed
// or repeated URL parameters like the empty "All" option.
function filterId(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return id > 0 && id <= 2_147_483_647 ? id : null;
}

export async function catalog(p: Record<string, string>) {
  const loc = filterId(p.location);
  const filter = ` from catalog c left join balances b on b.item_id=c.id and b.location_id=$1
    where ($2='' or strpos(lower(c.name),lower($2))>0 or strpos(lower(c.sku),lower($2))>0)
    and ($3::int is null or c.category_id=$3) and ($4='all' or c.archived=($4='archived'))
    and (not $5 or c.total<=c.reorder_level) and ($1::int is null or b.item_id is not null)`;
  const args = [
    loc,
    p.q ?? "",
    filterId(p.category),
    p.status ?? "active",
    p.low === "1",
  ];
  const total = Number(
    (await pool.query("select count(*)" + filter, args)).rows[0].count,
  );
  const page = Math.max(
    1,
    Math.min(Math.ceil(total / 10), Math.floor(Number(p.page)) || 1),
  );
  const sort =
    p.sort === "stock"
      ? "on_hand"
      : p.sort === "reorder"
        ? "c.reorder_level"
        : "c.name";
  const rows = (
    await pool.query(
      "select c.*,case when $1::int is null then c.total else coalesce(b.qty,0) end as on_hand" +
        filter +
        " order by " +
        sort +
        (p.dir === "desc" ? " desc" : " asc") +
        ",c.id limit 10 offset $6",
      [...args, (page - 1) * 10],
    )
  ).rows;
  return { rows, total, page };
}
export async function dashboard() {
  const [metrics, categories, locations, weeks] = await Promise.all([
    pool.query(`select count(*) filter(where not archived) active,count(*) filter(where not archived and total<=reorder_level) low,
      (select count(*) from movements where at>=current_date) today,
      (select count(distinct item_id) from movements where at>=date_trunc('week',now())) weekly from catalog`),
    pool.query(
      "select c.name,coalesce(sum(i.total),0) qty from categories c left join catalog i on i.category_id=c.id group by c.id order by qty desc,c.name",
    ),
    pool.query(
      "select l.name,coalesce(sum(b.qty),0) qty from locations l left join balances b on l.id=b.location_id group by l.id order by qty desc,l.name",
    ),
    pool.query(`select to_char(w,'Mon DD') label,coalesce(sum(quantity) filter(where kind='receipt'),0) receipt,
      coalesce(sum(quantity) filter(where kind='issue'),0) issue from generate_series(date_trunc('week',now())-interval '7 weeks',date_trunc('week',now()),interval '1 week') w
      left join movements on at>=w and at<w+interval '1 week' group by w order by w`),
  ]);
  return {
    metrics: metrics.rows[0],
    categories: categories.rows,
    locations: locations.rows,
    weeks: weeks.rows,
  };
}
