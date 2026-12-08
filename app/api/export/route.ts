import { currentActor } from "@/lib/auth";
import { exportStock } from "@/lib/csv";
export async function GET() {
  if (!(await currentActor()))
    return new Response("Sign in required.", { status: 401 });
  return new Response(await exportStock(), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="stock-position.csv"',
      "Cache-Control": "no-store",
    },
  });
}
