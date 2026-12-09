import Link from "next/link";
import { requireActor } from "@/lib/auth";
import { openAlertCount } from "@/lib/queries";
import { Navigation } from "./navigation";
import { Brand, Icon } from "../icons";
import { logout } from "../actions";
export const dynamic = "force-dynamic";
export default async function Workspace({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await requireActor();
  const count = await openAlertCount();
  return (
    <div className="shell">
      <a className="skip" href="#workspace">
        Skip to content
      </a>
      <aside>
        <Link className="home" href="/">
          <Brand />
        </Link>
        <Navigation count={count} manager={actor.role === "manager"} />
        <footer>
          <div>
            <strong>{actor.role}</strong>
            <small>{actor.email}</small>
          </div>
          <form action={logout}>
            <button className="quiet">
              <Icon name="logout" />
              Sign out
            </button>
          </form>
        </footer>
      </aside>
      <main id="workspace" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
