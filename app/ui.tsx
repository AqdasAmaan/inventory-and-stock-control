"use client";
import { useActionState, type ReactNode } from "react";
import Link from "next/link";
import { signIn, submit, type Result } from "./actions";
export function Form({
  op,
  children,
  label = "Save",
  login = false,
}: {
  op?: string;
  children?: ReactNode;
  label?: string;
  login?: boolean;
}) {
  const [result, action, pending] = useActionState<Result, FormData>(
    login ? signIn : submit,
    {},
  );
  return (
    <form action={action} className="entry">
      {op && <input type="hidden" name="op" value={op} />}
      {children}
      <div>
        <button disabled={pending}>{pending ? "Saving…" : label}</button>
      </div>
      {result.error && (
        <span role="alert" className="error">
          {result.error}
        </span>
      )}
      {result.ok && (
        <span role="status" className="success">
          {result.ok}{" "}
          {result.item && <Link href={"/items/" + result.item}>Open item</Link>}
        </span>
      )}
    </form>
  );
}
