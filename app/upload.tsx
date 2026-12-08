"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Report } from "@/lib/csv";
export function Upload({ kind }: { kind: string }) {
  const [report, setReport] = useState<Report[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <>
      <form
        className="entry"
        onSubmit={async (e) => {
          e.preventDefault();
          const body = new FormData(e.currentTarget);
          setBusy(true);
          setError("");
          setReport(null);
          try {
            const res = await fetch("/api/import", { method: "POST", body });
            const result = await res.json();
            if (!res.ok) throw Error(result.error);
            setReport(result.report);
            router.refresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Upload failed.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <input type="hidden" name="kind" value={kind} />
        <label>
          CSV file
          <input name="file" required type="file" accept=".csv,text/csv" />
        </label>
        <div>
          <button disabled={busy}>{busy ? "Importing…" : "Import CSV"}</button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {report && (
        <div role="status">
          <p>
            {report.filter((r) => r.ok).length} of {report.length} rows imported
          </p>
          {report.map((r) => (
            <div className="balance" key={r.row}>
              <b>Row {r.row}</b>
              <span>{r.detail}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
