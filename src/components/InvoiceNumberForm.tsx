"use client";

import { useActionState, useState } from "react";
import { setInvoiceNumber, type OrderState } from "@/app/orders";

/** The invoice on a shipped sales order: its number can be changed, and it prints. */
export function InvoiceNumberForm({ orderId, number, noDownload }: { orderId: string; number: string; noDownload?: boolean }) {
  const [state, action, pending] = useActionState<OrderState, FormData>(setInvoiceNumber, {});
  const [value, setValue] = useState(number);
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-md bg-zinc-50 p-3 text-sm">
      <form action={action} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="orderId" value={orderId} />
        <label>
          <span className="label">Invoice #</span>
          <input name="invoiceNumber" required maxLength={40} value={value} onChange={(e) => setValue(e.target.value)} className="input w-48" />
        </label>
        <button disabled={pending} className="btn-secondary">
          Save number
        </button>
      </form>
      {!noDownload && (
        <a href={`/api/orders/${orderId}/invoice`} className="btn-primary">
          Download invoice
        </a>
      )}
      {state.error && (
        <p role="alert" className="w-full text-red-700">
          {state.error}
        </p>
      )}
    </div>
  );
}
