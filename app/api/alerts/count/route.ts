import { currentActor } from "@/lib/auth";
import { openAlertCount } from "@/lib/queries";

export async function GET() {
  if (!(await currentActor())) return new Response(null, { status: 401 });
  return Response.json(await openAlertCount(), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
