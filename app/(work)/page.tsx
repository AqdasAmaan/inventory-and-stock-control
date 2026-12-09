import Link from "next/link";
import { dashboard } from "@/lib/queries";
import { fmt, openAlerts, AlertRows } from "@/app/stock";
import { Icon } from "@/app/icons";
function Breakdown({
  title,
  rows,
}: {
  title: string;
  rows: Record<string, string>[];
}) {
  const peak = Math.max(1, ...rows.map((r) => Number(r.qty)));
  return (
    <section className="panel breakdown">
      <h2>{title}</h2>
      {!rows.length && <p className="empty">No stock data yet.</p>}
      {rows.map((r) => (
        <div className="balance" key={r.name}>
          <span>{r.name}</span>
          <div className="track" aria-hidden="true">
            <div style={{ width: (Number(r.qty) / peak) * 100 + "%" }} />
          </div>
          <strong>{fmt(r.qty)}</strong>
        </div>
      ))}
    </section>
  );
}
export default async function Overview() {
  const [{ metrics, categories, locations, weeks }, alerts] = await Promise.all(
    [dashboard(), openAlerts(3)],
  );
  const max = Math.max(
    1,
    ...weeks.flatMap((w) => [Number(w.receipt), Number(w.issue)]),
  );
  return (
    <>
      <header>
        <h1>Overview</h1>
        <Link className="button" href="/items">
          Open inventory <Icon name="arrow" />
        </Link>
      </header>
      <div className="stats">
        {(
          [
            ["Active items", metrics.active, "box", "/items"],
            ["At or below reorder", metrics.low, "alert", "/items?low=1"],
            ["Movements today", metrics.today, "move"],
            ["Items moved this week", metrics.weekly, "calendar"],
          ] as const
        ).map(([label, n, icon, href]) => (
          <article key={label}>
            <div>
              <small>{href ? <Link href={href}>{label}</Link> : label}</small>
              <strong>{fmt(n)}</strong>
            </div>
            <i className={icon === "alert" && Number(n) > 0 ? "warn" : ""}>
              <Icon name={icon} />
            </i>
          </article>
        ))}
      </div>
      <div className="grid dashboard">
        <section className="panel">
          <div className="sectionhead">
            <h2>Open low-stock alerts</h2>
            <Link href="/alerts">
              View all <Icon name="arrow" />
            </Link>
          </div>
          <AlertRows rows={alerts} />
        </section>
        <section className="panel volume">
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
                  <span className="sr-only">Receipts </span>
                  {fmt(w.receipt)} / <span className="sr-only">Issues </span>
                  {fmt(w.issue)}
                </small>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="grid dashboard">
        <Breakdown title="On hand by category" rows={categories} />
        <Breakdown title="On hand by location" rows={locations} />
      </div>
    </>
  );
}
