"use client";

import { useActionState } from "react";
import { saveInvoiceSettings, saveLogo, saveProfile, setAccess, type ProfileState } from "@/app/account";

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

function Result({ state }: { state: ProfileState }) {
  if (state.error) return <p role="alert" className="text-sm text-red-700">{state.error}</p>;
  return state.done ? <p className="text-sm text-green-700">{state.done}</p> : null;
}

const save = "rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";

export function LogoForm({ hasLogo }: { hasLogo: boolean }) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(saveLogo, {});
  return (
    <form action={action} className="space-y-2">
      {hasLogo && (
        // A private file behind sign-in, so next/image can't optimise it.
        // eslint-disable-next-line @next/next/no-img-element
        <img key={state.done} src="/api/logo" alt="Your logo" className="max-h-24 max-w-full" />
      )}
      <input type="file" name="logo" accept="image/png,image/jpeg" aria-label="Logo file" className="block w-full text-sm" />
      <p className="text-sm text-zinc-500">PNG or JPEG, up to 1 MB. Wide logos look best.</p>
      <div className="flex gap-2">
        <button disabled={pending} className={save}>
          Upload logo
        </button>
        {hasLogo && (
          <button name="remove" value="1" disabled={pending} className="rounded-md border border-zinc-300 px-4 py-2 text-sm text-red-600">
            Remove
          </button>
        )}
      </div>
      <Result state={state} />
    </form>
  );
}

export function InvoiceSettingsForm({ initial }: { initial: Record<string, string> }) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(saveInvoiceSettings, {});
  const v = state.values ?? initial;
  const area = (name: string, label: string, rows: number, hint?: string) => (
    <label className="block text-sm">
      {label}
      {hint && <span className="block text-zinc-500">{hint}</span>}
      <textarea name={name} rows={rows} defaultValue={v[name]} className={input} />
    </label>
  );
  return (
    <form action={action} className="space-y-3">
      <label className="block w-40 text-sm">
        Usual sales tax %
        <input name="defaultTax" inputMode="decimal" defaultValue={v.defaultTax} className={input} />
      </label>
      {area("invoiceFinePrint", "Fine print on invoices", 5)}
      {area("quoteFinePrint", "Fine print on quotes", 4)}
      {area("quoteTerms", "Terms and conditions (bottom of quotes)", 12, 'A line ending with ":" is a heading, and a line starting with "- " is a bullet.')}
      <Result state={state} />
      <button disabled={pending} className={save}>
        Save
      </button>
    </form>
  );
}
