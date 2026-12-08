import { currentActor } from "@/lib/auth";
import { importCsv } from "@/lib/csv";
import { message } from "@/lib/db";
import { revalidatePath } from "next/cache";
export async function POST(request: Request) {
  const actor = await currentActor();
  if (!actor)
    return Response.json({ error: "Sign in required." }, { status: 401 });
  if (
    request.headers.get("origin") &&
    new URL(request.headers.get("origin")!).host !== request.headers.get("host")
  )
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  try {
    const form = await request.formData(),
      kind = form.get("kind"),
      file = form.get("file");
    if (kind !== "items" && kind !== "receipts")
      return Response.json(
        { error: "Choose a supported import type." },
        { status: 400 },
      );
    if (kind === "items" && actor.role !== "manager")
      return Response.json(
        { error: "Manager access required." },
        { status: 403 },
      );
    if (!(file instanceof File) || !file.size || file.size > 1024 * 1024)
      return Response.json(
        { error: "Select a CSV file up to 1 MB." },
        { status: 400 },
      );
    const report = await importCsv(actor, kind, await file.text());
    revalidatePath("/", "layout");
    return Response.json({ report });
  } catch (e) {
    return Response.json({ error: message(e) }, { status: 400 });
  }
}
