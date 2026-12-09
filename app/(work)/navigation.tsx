"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Icon } from "../icons";
import AlertBadge from "./alert-badge";

const pages = [
  ["/", "Overview", "overview"],
  ["/items", "Inventory", "box"],
  ["/alerts", "Low stock", "alert"],
  ["/files", "Imports & exports", "files"],
  ["/settings", "Settings", "settings"],
] as const;

export function Navigation({
  count,
  manager,
}: {
  count: number;
  manager: boolean;
}) {
  const path = usePathname();
  return (
    <nav aria-label="Workspace">
      {pages.map(([href, label, icon]) =>
        href === "/settings" && !manager ? null : (
          <Link
            key={href}
            href={href}
            aria-current={
              path === href
                ? "page"
                : path.startsWith(href + "/")
                  ? "location"
                  : undefined
            }
          >
            <Icon name={icon} />
            {label}
            {href === "/alerts" && <AlertBadge count={count} />}
          </Link>
        ),
      )}
    </nav>
  );
}
