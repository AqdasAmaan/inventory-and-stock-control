"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

export default function AlertBadge({ count }: { count: number }) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const controller = new AbortController();
    async function checkCount() {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/alerts/count", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) return;
        const current = await response.json();
        // Refresh the list and the persistent navigation together.
        if (!controller.signal.aborted && current !== count) router.refresh();
      } catch {
        // Keep the last server count until the next successful check.
      }
    }
    void checkCount();
    const timer = window.setInterval(checkCount, 15000);
    document.addEventListener("visibilitychange", checkCount);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", checkCount);
    };
  }, [pathname, count, router]);

  return <b aria-live="polite">{count}</b>;
}
