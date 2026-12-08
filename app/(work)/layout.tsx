import Link from "next/link";
import { requireActor } from "@/lib/auth";
import { pool } from "@/lib/db";
import { alertSQL } from "@/lib/queries";
import { logout } from "../actions";
export const dynamic = "force-dynamic";
export default async function Workspace({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await requireActor(),
    count = (await pool.query("select count(*) from (" + alertSQL + ") a"))
      .rows[0].count;
  return (
    <div className="shell">
      <aside>
        <Link className="brand" href="/">
          <i>▤</i> Stockroom
        </Link>
        <nav>
          <Link href="/">Overview</Link>
          <Link href="/items">Inventory</Link>
          <Link href="/alerts">
            Low stock <b>{count}</b>
          </Link>
          <Link href="/files">Imports &amp; exports</Link>
          {actor.role === "manager" && <Link href="/settings">Settings</Link>}
        </nav>
        <footer>
          <strong>{actor.role}</strong>
          <small>{actor.email}</small>
          <form action={logout}>
            <button className="quiet">Sign out</button>
          </form>
        </footer>
      </aside>
      <main>{children}</main>
    </div>
  );
}
