import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { pool, InputError } from "./db";
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}
function passwordMatches(password: string, hash: string) {
  const [salt, key] = hash.split(":");
  return timingSafeEqual(
    scryptSync(password, salt, 64),
    Buffer.from(key, "hex"),
  );
}
export async function login(email: string, password: string) {
  let id: number | undefined;
  if (process.env.AUTH_MODE === "local") {
    const row = (
      await pool.query("select id,password_hash from accounts where email=$1", [
        email.toLowerCase(),
      ])
    ).rows[0];
    if (row?.password_hash && passwordMatches(password, row.password_hash))
      id = row.id;
  } else {
    const provider = createClient(
      (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL)!,
      (process.env.SUPABASE_PUBLISHABLE_KEY ??
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data, error } = await provider.auth.signInWithPassword({
      email,
      password,
    });
    if (!error && data.user)
      id = (
        await pool.query("select id from accounts where provider_id=$1", [
          data.user.id,
        ])
      ).rows[0]?.id;
  }
  if (!id) throw new InputError("Email or password is incorrect.");
  const token = randomBytes(32).toString("hex");
  await pool.query(
    "insert into sessions values($1,$2,now()+interval '8 hours')",
    [digest(token), id],
  );
  return token;
}
