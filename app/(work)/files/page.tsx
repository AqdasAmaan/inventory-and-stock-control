import { requireActor } from "@/lib/auth";
import { headers, type ImportKind } from "@/lib/csv";
import { Upload } from "@/app/upload";
export default async function Files() {
  const actor = await requireActor(),
    kinds: ImportKind[] =
      actor.role === "manager" ? ["items", "receipts"] : ["receipts"];
  return (
    <>
      <header>
        <h1>Imports &amp; exports</h1>
      </header>
      <div className={kinds.length > 1 ? "grid" : undefined}>
        {kinds.map((k) => (
          <section className="panel" key={k}>
            <h2>Import {k}</h2>
            <p id={k + "-headers"} className="muted">
              Required header row
              <code className="csv-headers">{headers[k].join(",")}</code>
            </p>
            <Upload kind={k} />
          </section>
        ))}
      </div>
      <section className="panel sectionhead">
        <div>
          <h2>Stock position</h2>
          <small>On-hand quantities for every item and location.</small>
        </div>
        <a className="button secondary" href="/api/export">
          Download CSV
        </a>
      </section>
    </>
  );
}
