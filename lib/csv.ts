import { CsvError, parse } from "csv-parse/sync";
import { InputError, pool, manager, message, type Actor } from "./db";
import { move, saveItem } from "./inventory";
export const headers = {
  items: ["sku", "name", "description", "unit", "reorder_level", "category"],
  receipts: ["sku", "location", "quantity"],
};
export type ImportKind = keyof typeof headers;
export type Report = { row: number; ok: boolean; detail: string };

// Keep the starting spreadsheet line even when a field spans several lines.
function* csvRows(text: string) {
  const lines = text.replace(/^\uFEFF/, "").split(/(?<=\n)|(?<=\r)(?!\n)/);
  for (let start = 0; start < lines.length; start++) {
    if (!lines[start].trim()) continue;
    const row = start + 1;
    let end = start;
    while (true) {
      try {
        const [record] = parse(lines.slice(start, end + 1).join(""), {
          trim: true,
        });
        yield { row, record };
        start = end;
        break;
      } catch (error) {
        if (!(error instanceof CsvError)) throw error;
        if (error.code === "CSV_QUOTE_NOT_CLOSED") {
          // A quoted field may continue until the next line containing a quote.
          do {
            end++;
          } while (end < lines.length && !lines[end].includes('"'));
          if (end < lines.length) continue;
        }
        // Resume just after the broken line, preserving subsequent valid rows.
        yield { row, record: null };
        break;
      }
    }
  }
}

export async function importCsv(actor: Actor, kind: ImportKind, text: string) {
  if (kind === "items") manager(actor);
  const records = csvRows(text);
  const header = records.next();
  const names = header.done ? [] : (header.value.record ?? []);
  const expected = headers[kind];
  if (
    names.length !== expected.length ||
    expected.some((k) => !names.includes(k))
  )
    throw new InputError("Expected CSV headers: " + expected.join(", "));
  const report: Report[] = [];
  for (const { row, record } of records) {
    try {
      if (!record)
        throw new InputError(
          "Malformed CSV quoting. Check for missing or stray double quotes.",
        );
      if (record.length !== names.length)
        throw new InputError("Incorrect number of columns.");
      const f = Object.fromEntries(names.map((k, i) => [k, record[i]]));
      if (kind === "items") {
        const category = (
          await pool.query("select id from categories where name=$1", [
            f.category,
          ])
        ).rows[0];
        if (!category) throw new InputError("Unknown category: " + f.category);
        await saveItem(actor, { ...f, category_id: String(category.id) });
      } else {
        const item = (
          await pool.query("select id from items where sku=$1", [f.sku])
        ).rows[0];
        if (!item) throw new InputError("Unknown SKU: " + f.sku);
        const location = (
          await pool.query("select id from locations where name=$1", [
            f.location,
          ])
        ).rows[0];
        if (!location) throw new InputError("Unknown location: " + f.location);
        await move(actor, item.id, {
          ...f,
          kind: "receipt",
          location_id: String(location.id),
        });
      }
      report.push({ row, ok: true, detail: "Imported" });
    } catch (e) {
      report.push({ row, ok: false, detail: message(e) });
    }
  }
  return report;
}
export async function exportStock() {
  const rows = (
    await pool.query(
      "select i.sku,i.name,l.name location,i.unit,coalesce(b.qty,0) qty from items i cross join locations l left join balances b on b.item_id=i.id and b.location_id=l.id order by i.sku,l.name",
    )
  ).rows;
  function cell(value: string) {
    const safe = /^[=+@\-\t\r]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  return (
    [
      "sku,name,location,unit,on_hand",
      ...rows.map((r) =>
        [r.sku, r.name, r.location, r.unit, r.qty].map(cell).join(","),
      ),
    ].join("\r\n") + "\r\n"
  );
}
