import { Pool, type PoolClient } from "pg";

const shared = globalThis as typeof globalThis & { stockPool?: Pool };
export const pool = (shared.stockPool ??= new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 6,
  onConnect: async (client) => {
    await client.query(
      "set search_path to stock,pg_catalog; set timezone to 'UTC'",
    );
  },
}));
export async function transaction<T>(work: (db: PoolClient) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query("begin");
    const result = await work(db);
    await db.query("commit");
    return result;
  } catch (error) {
    await db.query("rollback");
    throw error;
  } finally {
    db.release();
  }
}
export type Actor = { id: number; email: string; role: "manager" | "staff" };
export class InputError extends Error {}
export function manager(actor: Actor) {
  if (actor.role !== "manager")
    throw new InputError("Manager access required.");
}
export function required(value: unknown, label: string) {
  const clean = String(value ?? "").trim();
  if (!clean) throw new InputError(label + " is required.");
  return clean;
}
export function decimal(value: unknown, label: string) {
  const clean = required(value, label);
  if (!/^-?\d{1,11}(\.\d{1,3})?$/.test(clean))
    throw new InputError(
      label + " must be a number with up to three decimal places.",
    );
  return clean;
}
export function message(error: unknown) {
  if (error instanceof InputError) return error.message;
  const { code, constraint } = (error ?? {}) as {
    code?: string;
    constraint?: string;
  };
  if (code === "23514" && constraint === "items_reorder_level_check")
    return "Reorder level must be zero or greater.";
  if (code === "23505") {
    if (constraint === "items_sku_key")
      return "An item with this SKU already exists.";
    if (constraint === "assignments_pkey")
      return "This staff assignment already exists.";
    return "This name already exists.";
  }
  if (code === "23503")
    return "Referenced item, category or location does not exist or is still in use.";
  if (["22P02", "23514", "22003"].includes(code ?? ""))
    return "Invalid field value.";
  console.error("Inventory operation failed", {
    code,
    type: (error as Error)?.name,
  });
  return "Operation failed. Please retry.";
}
