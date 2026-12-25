"use client";

import { useActionState } from "react";
import { convertQuote, recordPayment, recordVendorPayment, saveCustomer, type SalesState } from "@/app/sales";
import { PAYMENT_METHODS } from "@/lib/documents";

const input = "mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";
const primary = "rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";

export function CustomerForm({ customer }: { customer?: { id: string; name: string; company: string; email: string; phone: string; address: string } }) {
  const [state, action, pending] = useActionState<SalesState, FormData>(saveCustomer, {});
  const v = state.values ?? customer ?? { name: "", company: "", email: "", phone: "", address: "" };
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      {customer && <input type="hidden" name="id" value={customer.id} />}
      {(["name", "company", "email", "phone", "address"] as const).map((field) => (
        <label key={field} className="min-w-40 flex-1 text-sm capitalize">
          {field}
          <input name={field} required={field === "name"} type={field === "email" ? "email" : "text"} defaultValue={v[field]} className={input} />
        </label>
      ))}
      <button disabled={pending} className={primary}>
        {customer ? "Save" : "Add customer"}
      </button>
      {state.error && <p role="alert" className="w-full text-sm text-red-700">{state.error}</p>}
      {state.done && <p className="w-full text-sm text-green-700">{state.done}</p>}
    </form>
  );
}

export function ConvertButton({ quoteId }: { quoteId: string }) {
  const [state, action, pending] = useActionState<SalesState, FormData>(convertQuote, {});
  return (
    <form action={action}>
      <input type="hidden" name="quoteId" value={quoteId} />
      <button disabled={pending} className={primary}>
        Convert to invoice
      </button>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    </form>
  );
}

export function PaymentForm({
  documentId,
  paidCents,
  balanceCents,
  vendor,
}: {
  /** The invoice; for a vendor, the shipped order. */
  documentId: string;
  paidCents: number;
  balanceCents: number;
  vendor?: boolean;
}) {
  const [state, action, pending] = useActionState<SalesState, FormData>(vendor ? recordVendorPayment : recordPayment, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 rounded-md bg-zinc-50 p-3">
      <input type="hidden" name="documentId" value={documentId} />
      <input type="hidden" name="wasPaid" value={paidCents} />
      <label className="w-32">
        Amount ($)
        <input key={balanceCents} name="amount" required inputMode="decimal" defaultValue={(balanceCents / 100).toFixed(2)} className={input} />
      </label>
      <label className="w-36">
        Method
        <select name="method" className={input}>
          {PAYMENT_METHODS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label className="min-w-40 flex-1">
        Check # or reference
        <input name="reference" className={input} />
      </label>
      <button disabled={pending} className={primary}>
        Record payment
      </button>
      {state.error && <p role="alert" className="w-full text-red-700">{state.error}</p>}
    </form>
  );
}
