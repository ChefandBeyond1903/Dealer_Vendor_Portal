"use client";

import { useActionState } from "react";
import { saveProfile, setAccess, type ProfileState } from "@/app/account";

const input = "mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";

const FIELDS: [name: string, label: string, wide?: boolean][] = [
  ["name", "Company name", true],
  ["contactName", "Contact person"],
  ["phone", "Phone"],
  ["email", "Company email"],
  ["website", "Website"],
  ["address", "Street address", true],
  ["city", "City"],
  ["state", "State"],
  ["zip", "ZIP code"],
  ["taxId", "Tax ID or resale number"],
];

export function ProfileForm({ initial }: { initial: Record<string, string> }) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(saveProfile, {});
  const v = state.values ?? initial;
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      {FIELDS.map(([name, label, wide]) => (
        <label key={name} className={`text-sm ${wide ? "sm:col-span-2" : ""}`}>
          {label}
          <input name={name} required={name === "name"} type={name === "email" ? "email" : "text"} defaultValue={v[name]} className={input} />
        </label>
      ))}
      <div className="sm:col-span-2">
        {state.error && <p role="alert" className="mb-2 text-sm text-red-700">{state.error}</p>}
        {state.done && <p className="mb-2 text-sm text-green-700">{state.done}</p>}
        <button disabled={pending} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          Save
        </button>
      </div>
    </form>
  );
}

export function AccessButton({ companyId, status, label, warn }: { companyId: string; status: "APPROVED" | "BLOCKED"; label: string; warn?: string }) {
  return (
    <form
      action={setAccess}
      onSubmit={(e) => {
        if (warn && !confirm(warn)) e.preventDefault();
      }}
    >
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="status" value={status} />
      <button
        className={
          status === "APPROVED"
            ? "rounded-md bg-indigo-600 px-3 py-1 text-sm font-medium text-white"
            : "rounded-md border border-zinc-300 px-3 py-1 text-sm text-red-600"
        }
      >
        {label}
      </button>
    </form>
  );
}
