import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { digest } from "./identity";
import { pool, type Actor } from "./db";
export async function currentActor(): Promise<Actor | null> {
  const token = (await cookies()).get("stock_session")?.value;
  if (!token) return null;
  return (
    (
      await pool.query<Actor>(
        "select a.id,a.email,a.role from accounts a join sessions s on a.id=s.account_id where s.token_hash=$1 and s.expires_at>now()",
        [digest(token)],
      )
    ).rows[0] ?? null
  );
}
export async function requireActor() {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  return actor;
}
