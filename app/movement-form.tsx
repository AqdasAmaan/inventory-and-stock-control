"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";
import { submit, type Result } from "./actions";
import { Options, type Option } from "./fields";

// The shared action returns a message, not a field identifier.
function errorField(message: string) {
  if (/quantity|insufficient stock/i.test(message)) return "quantity";
  if (/destination|different locations/i.test(message)) return "destination_id";
  if (/adjustment reason/i.test(message)) return "reason";
  if (/^Location is required/.test(message)) return "location_id";
}

export function MovementForm({
  item,
  locations,
  manager,
}: {
  item: Option & { sku: string; unit: string };
  locations: Option[];
  manager: boolean;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [kind, setKind] = useState("receipt");
  const [quantity, setQuantity] = useState("");
  const [source, setSource] = useState(String(locations[0]?.id ?? ""));
  const [destination, setDestination] = useState("");
  const [reason, setReason] = useState("");
  const [edited, setEdited] = useState(false);
  const [result, action, pending] = useActionState<Result, FormData>(
    async (_: Result, data: FormData) => {
      const response = await submit({}, data);
      if (response.ok) {
        setQuantity("");
        setReason("");
      }
      setEdited(false);
      return response;
    },
    {},
  );
  const error = !edited && !pending && result.error;
  const field = error ? errorField(error) : undefined;
  useEffect(() => {
    if (field)
      form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [field, result]);

  if (!locations.length)
    return (
      <p className="muted">
        {manager
          ? "Add a location in Settings to record stock."
          : "Ask a manager to assign you a location before recording stock."}
      </p>
    );

  const transfer = kind === "transfer";
  const adjustment = kind === "adjustment";
  const from = locations.find((l) => String(l.id) === source);
  const to = locations.find((l) => String(l.id) === destination);
  const invalid = (name: string) =>
    field === name
      ? { "aria-invalid": true, "aria-describedby": "movement-error" }
      : {};
  const feedback = (
    <span id="movement-error" className="error" role="alert">
      {error}
    </span>
  );
  const verb = transfer
    ? "Transfer"
    : adjustment
      ? "Adjust by"
      : kind === "receipt"
        ? "Receive"
        : "Issue";

  return (
    <form
      ref={form}
      onSubmit={(event) => {
        // A form action resets native selects even when the server returns a
        // validation error. Dispatch explicitly so the draft stays intact.
        event.preventDefault();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
      className="entry"
      onChange={() => setEdited(true)}
    >
      <input type="hidden" name="op" value="move" />
      <input type="hidden" name="id" value={item.id} />
      <div className="fields">
        <label>
          Movement type
          <select
            name="kind"
            disabled={pending}
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="receipt">Receipt</option>
            <option value="issue">Issue</option>
            <option value="transfer" disabled={locations.length < 2}>
              Transfer
            </option>
            {manager && <option value="adjustment">Adjustment</option>}
          </select>
        </label>
        <label>
          Quantity ({item.unit})
          <input
            name="quantity"
            type="number"
            step=".001"
            required
            disabled={pending}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder={adjustment ? "e.g. -2 or 2" : "0"}
            {...invalid("quantity")}
          />
          {field === "quantity" && feedback}
        </label>
        <label>
          {transfer
            ? "From location"
            : kind === "receipt"
              ? "Receiving location"
              : kind === "issue"
                ? "Issue from"
                : "Location"}
          <select
            name="location_id"
            required
            disabled={pending}
            value={from ? source : ""}
            onChange={(e) => setSource(e.target.value)}
            {...invalid("location_id")}
          >
            {!from && <option value="">Select location</option>}
            <Options rows={locations} />
          </select>
          {field === "location_id" && feedback}
        </label>
        {transfer && (
          <label>
            Transfer destination
            <select
              name="destination_id"
              required
              disabled={pending}
              value={to ? destination : ""}
              onChange={(e) => setDestination(e.target.value)}
              {...invalid("destination_id")}
            >
              <option value="">Select destination</option>
              <Options rows={locations} />
            </select>
            {field === "destination_id" && feedback}
          </label>
        )}
        {adjustment && manager && (
          <label>
            Adjustment reason
            <input
              name="reason"
              required
              disabled={pending}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              {...invalid("reason")}
            />
            {field === "reason" && feedback}
          </label>
        )}
      </div>
      {locations.length === 1 && (
        <small>Transfers require access to two locations.</small>
      )}
      <div className="movement-summary">
        <strong>
          {item.name} · {item.sku}
        </strong>
        <small>
          {verb} {quantity || "…"} {item.unit}{" "}
          {kind === "receipt" || adjustment ? "at" : "from"} {from?.name || "…"}
          {transfer && " to " + (to?.name || "…")}
        </small>
      </div>
      <div>
        <button disabled={pending}>
          {pending ? "Recording…" : "Record movement"}
        </button>
      </div>
      {error && !field && feedback}
      {!edited && !pending && result.ok && (
        <span role="status" className="success">
          Movement recorded.
        </span>
      )}
    </form>
  );
}
