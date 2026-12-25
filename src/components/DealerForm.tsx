"use client";

import { startTransition, useActionState } from "react";
import { saveDealerDetails, type DealerState } from "@/app/connections";

const FIELDS = [
  ["contactName", "Contact name", "sm:col-span-2"],
  ["phone", "Phone", "sm:col-span-2"],
  ["email", "Email", "sm:col-span-2"],
  ["address", "Street address", "sm:col-span-3"],
  ["city", "City", "sm:col-span-1"],
  ["state", "State", "sm:col-span-1"],
  ["zip", "ZIP", "sm:col-span-1"],
] as const;

export function DealerForm({ connectionId, values, notes }: { connectionId: string; values: Record<string, string>; notes: string }) {
  const [state, action, pending] = useActionState<DealerState, FormData>(saveDealerDetails, {});
  return (
    <form
      action={action}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="grid gap-2 text-sm sm:grid-cols-6"
    >
      <input type="hidden" name="connectionId" value={connectionId} />
      {FIELDS.map(([name, label, span]) => (
        <label key={name} className={span}>
          <span className="label">{label}</span>
          <input name={name} type={name === "email" ? "email" : "text"} defaultValue={values[name]} className="input" />
        </label>
      ))}
      <label className="sm:col-span-6">
        <span className="label">Your notes (the dealer never sees these)</span>
        <textarea name="notes" rows={2} defaultValue={notes} className="input" />
      </label>
      <div className="sm:col-span-6">
        <button disabled={pending} className="btn-secondary">
          Save details
        </button>
        {state.error && <p role="alert" className="text-red-700">{state.error}</p>}
        {state.done && <p className="text-green-700">{state.done}</p>}
      </div>
    </form>
  );
}
