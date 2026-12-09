"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ImportKind, Report } from "@/lib/csv";

type FileReport = { filename: string; rows: Report[] };

function ImportReport({ filename, rows }: FileReport) {
  const accepted = rows.filter((r) => r.ok);
  const rejected = rows.filter((r) => !r.ok);
  return (
    <div className="import-report">
      <div role="status">
        <small>{filename}</small>
        {rows.length ? (
          <>
            <p>
              <strong>
                {accepted.length} of {rows.length} rows imported
              </strong>
            </p>
            <p>
              <span className="pill good">{accepted.length} accepted</span>{" "}
              <span className={rejected.length ? "pill bad" : "pill"}>
                {rejected.length} rejected
              </span>
            </p>
          </>
        ) : (
          <p>No data rows found. Add rows below the CSV header.</p>
        )}
      </div>
      {rejected.length > 0 && (
        <>
          <p>
            Correct the rejected rows and upload only those rows with the
            header.
          </p>
          <div
            className="scroll"
            role="region"
            aria-label="Rejected rows"
            tabIndex={0}
          >
            <table aria-label="Rejected rows">
              <thead>
                <tr>
                  <th scope="col">CSV row</th>
                  <th scope="col">Reason for rejection</th>
                </tr>
              </thead>
              <tbody>
                {rejected.map((r) => (
                  <tr key={r.row}>
                    <td>Row {r.row}</td>
                    <td>{r.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {accepted.length > 0 && (
        <details>
          <summary>Accepted rows ({accepted.length})</summary>
          <p className="muted">
            CSV rows {accepted.map((r) => r.row).join(", ")}
          </p>
        </details>
      )}
    </div>
  );
}

export function Upload({ kind }: { kind: ImportKind }) {
  const [report, setReport] = useState<FileReport | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <>
      <form
        className="entry"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || report) return;
          const form = e.currentTarget;
          const body = new FormData(form);
          const file = body.get("file");
          if (!(file instanceof File)) return;
          setBusy(true);
          setError("");
          try {
            const res = await fetch("/api/import", { method: "POST", body });
            const result = await res.json();
            if (!res.ok) {
              setError(
                result.error || "Import failed. Check the file and try again.",
              );
              return;
            }
            form.reset();
            setReport({ filename: file.name, rows: result.report });
            router.refresh();
          } catch {
            setError(
              "Could not confirm the import. Check inventory before retrying to avoid duplicates.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <input type="hidden" name="kind" value={kind} />
        <label>
          CSV file (up to 1 MB)
          <input
            name="file"
            required
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            aria-describedby={kind + "-headers"}
            onChange={() => {
              setError("");
              setReport(null);
            }}
          />
        </label>
        <div>
          <button disabled={busy || !!report}>
            {busy ? "Importing…" : "Import CSV"}
          </button>
        </div>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {report && <ImportReport {...report} />}
    </>
  );
}
