"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireActor } from "@/lib/auth";
import { login, digest } from "@/lib/identity";
import { pool, manager, required, message, InputError } from "@/lib/db";
import {
  saveItem,
  archiveItem,
  move,
  dismiss,
  renameCategory,
} from "@/lib/inventory";
export type Result = { error?: string; ok?: string; item?: number };
export async function signIn(_: Result, form: FormData): Promise<Result> {
  try {
    const token = await login(
      String(form.get("email") ?? ""),
      String(form.get("password") ?? ""),
    );
    (await cookies()).set("stock_session", token, {
      httpOnly: true,
      sameSite: "lax",
      secure:
        process.env.NODE_ENV === "production" &&
        process.env.AUTH_MODE !== "local",
      path: "/",
      maxAge: 28800,
    });
  } catch (e) {
    return { error: message(e) };
  }
  redirect("/");
}
export async function logout() {
  const jar = await cookies(),
    token = jar.get("stock_session")?.value;
  if (token)
    await pool.query("delete from sessions where token_hash=$1", [
      digest(token),
    ]);
  jar.delete("stock_session");
  redirect("/login");
}
export async function submit(_: Result, form: FormData): Promise<Result> {
  const actor = await requireActor();
  const f = Object.fromEntries(
    Array.from(form.entries(), ([k, v]) => [k, String(v)]),
  );
  let item: number | undefined;
  try {
    switch (f.op) {
      case "item":
        item = await saveItem(actor, f, f.id ? Number(f.id) : undefined);
        break;
      case "archive":
        await archiveItem(actor, Number(f.id), f.value === "true");
        break;
      case "move":
        await move(actor, Number(f.id), f);
        break;
      case "dismiss":
        await dismiss(actor, Number(f.id));
        break;
      case "note":
        await pool.query(
          "insert into events(item_id,actor_id,kind,new_value) values($1,$2,'note',$3)",
          [f.id, actor.id, required(f.note, "Note")],
        );
        break;
      case "category":
      case "location": {
        manager(actor);
        const table = f.op === "category" ? "categories" : "locations";
        if (f.id && f.op === "category")
          await renameCategory(actor, Number(f.id), f.name);
        else if (f.id)
          await pool.query("update locations set name=$1 where id=$2", [
            required(f.name, "Name"),
            f.id,
          ]);
        else
          await pool.query("insert into " + table + "(name) values($1)", [
            required(f.name, "Name"),
          ]);
        break;
      }
      case "assignment": {
        manager(actor);
        if (f.value === "remove")
          await pool.query(
            "delete from assignments where account_id=$1 and location_id=$2",
            [f.account, f.location_id],
          );
        else if (
          !(
            await pool.query(
              "insert into assignments select id,$2 from accounts where id=$1 and role='staff'",
              [f.account, f.location_id],
            )
          ).rowCount
        )
          throw new InputError("Choose a staff account.");
        break;
      }
      default:
        throw new InputError("Unknown operation.");
    }
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/", "layout");
  return { ok: "Saved.", item };
}
