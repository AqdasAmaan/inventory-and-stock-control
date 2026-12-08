import Link from "next/link";
import { dashboard } from "@/lib/queries";
const fmt = (n: unknown) =>
  Number(n).toLocaleString("en-US", { maximumFractionDigits: 3 });
function Breakdown({
  title,
  rows,
}: {
  title: string;
  rows: Record<string, string>[];
}) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {rows.map((r) => (
        <div className="balance" key={r.name}>
          <span>{r.name}</span>
          <strong>{fmt(r.qty)}</strong>
        </div>
      ))}
    </section>
  );
}
export default async function Overview() {
  const { metrics, categories, locations, weeks } = await dashboard();
  const max = Math.max(
    1,
    ...weeks.flatMap((w) => [Number(w.receipt), Number(w.issue)]),
  );
  return (
    <>
      <header>
        <h1>Overview</h1>
        <Link className="button" href="/items">
          Open inventory →
        </Link>
      </header>
      <div className="stats">
        {[
          ["Active items", metrics.active],
          ["At or below reorder", metrics.low],
          ["Movements today", metrics.today],
          ["Items moved this week", metrics.weekly],
        ].map(([k, v]) => (
          <article key={k}>
            <small>{k}</small>
            <strong>{fmt(v)}</strong>
          </article>
        ))}
      </div>
      <section className="panel">
        <div className="sectionhead">
          <h2>Movement volume</h2>
          <small>Last 8 weeks · UTC</small>
        </div>
        <p className="legend">
          <i /> Receipts <i /> Issues
        </p>
        <div className="chart">
          {weeks.map((w) => (
            <div className="week" key={w.label}>
              <div className="bars">
                {["receipt", "issue"].map((k) => (
                  <span
                    key={k}
                    title={k + " " + fmt(w[k])}
                    style={{ height: (Number(w[k]) / max) * 100 + "%" }}
                  />
                ))}
              </div>
              <small>{w.label}</small>
              <small>
                {fmt(w.receipt)} / {fmt(w.issue)}
              </small>
            </div>
          ))}
        </div>
      </section>
      <div className="grid">
        <Breakdown title="On hand by category" rows={categories} />
        <Breakdown title="On hand by location" rows={locations} />
      </div>
    </>
  );
}
