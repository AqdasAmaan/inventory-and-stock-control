import { requireActor } from "@/lib/auth";
import { openAlerts, AlertRows } from "@/app/stock";

export default async function Alerts() {
  const actor = await requireActor();
  const rows = await openAlerts();
  return (
    <>
      <header>
        <h1>Low-stock alerts</h1>
        <span className="pill">{rows.length} open</span>
      </header>
      <section className="panel">
        <h2>At or below reorder level</h2>
        <p className="muted">
          Stock totals include all locations. Dismissed alerts stay hidden until
          stock recovers and drops again.
        </p>
        <AlertRows rows={rows} dismissible={actor.role === "manager"} />
      </section>
    </>
  );
}
