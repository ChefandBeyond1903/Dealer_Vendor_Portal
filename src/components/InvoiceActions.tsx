"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { deleteDocument, deleteVendorInvoice, editVendorInvoice, emailInvoice, type ActionState } from "@/app/invoiceActions";
import { formatMoney } from "@/lib/money";

/* The buttons and pop-ups on an invoice: email, delete, print, and a vendor's edit. */

export function DeleteInvoiceButton({ id, vendor, ask }: { id: string; vendor?: boolean; ask: string }) {
  return (
    <form action={vendor ? deleteVendorInvoice : deleteDocument} onSubmit={(e) => confirm(ask) || e.preventDefault()}>
      <input type="hidden" name={vendor ? "orderId" : "id"} value={id} />
      <button className="btn-ghost text-red-500">Delete</button>
    </form>
  );
}

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="btn-primary">
      Print
    </button>
  );
}

export function EmailModal({
  id,
  back,
  ready,
  to,
  subject,
  message,
  pdf,
}: {
  id: string;
  back: string;
  /** Whether the portal can send email itself. */
  ready: boolean;
  to: string;
  subject: string;
  message: string;
  pdf: string;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(emailInvoice, {});
  const [v, setV] = useState({ to, subject, message });
  const field = (name: keyof typeof v, label: string) => (
    <label className="block">
      <span className="label">{label}</span>
      {name === "message" ? (
        <textarea name={name} rows={6} value={v[name]} onChange={(e) => setV({ ...v, [name]: e.target.value })} className="input" />
      ) : (
        <input name={name} type={name === "to" ? "email" : "text"} value={v[name]} onChange={(e) => setV({ ...v, [name]: e.target.value })} className="input" />
      )}
    </label>
  );
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" className="card max-h-[90vh] w-full max-w-lg overflow-y-auto p-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Email</h2>
          <Link href={back} aria-label="Close" className="btn-ghost px-2 py-1">
            ✕
          </Link>
        </div>
        <form
          action={action}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            startTransition(() => action(data));
          }}
          className="space-y-3 text-sm"
        >
          <input type="hidden" name="id" value={id} />
          {field("to", "To")}
          {field("subject", "Subject")}
          {field("message", "Message")}
          {ready ? (
            <>
              <p className="text-xs text-zinc-400">The PDF is attached. Replies go to your company&apos;s email.</p>
              <button disabled={pending} className="btn-primary">
                {pending ? "Sending…" : "Send"}
              </button>
            </>
          ) : (
            <>
              <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Sending from the portal isn&apos;t set up yet. Download the PDF, then open your mail app and attach it.
              </p>
              <div className="flex flex-wrap gap-2">
                <a href={pdf} download className="btn-secondary">
                  Download PDF
                </a>
                <a
                  href={`mailto:${encodeURIComponent(v.to)}?subject=${encodeURIComponent(v.subject)}&body=${encodeURIComponent(v.message)}`}
                  className="btn-primary"
                >
                  Open my mail app
                </a>
              </div>
            </>
          )}
          {state.error && <p role="alert" className="text-red-700">{state.error}</p>}
          {state.done && <p className="text-green-700">{state.done}</p>}
        </form>
      </div>
    </div>
  );
}

type Line = { id: string; modelNumber: string; description: string; quantity: number; unitCostCents: number };
type Choice = { id: string; modelNumber: string; description: string; listPriceCents: number };

export function VendorInvoiceEditForm({
  orderId,
  lines,
  choices,
  shippingCents,
  adding,
}: {
  orderId: string;
  lines: Line[];
  choices: Choice[];
  shippingCents: number;
  /** Opened with "Add items". */
  adding: boolean;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(editVendorInvoice, {});
  const money = (cents: number) => (cents / 100).toFixed(2);
  const [rows, setRows] = useState(() => Object.fromEntries(lines.map((l) => [l.id, { qty: String(l.quantity), price: money(l.unitCostCents) }])));
  const [added, setAdded] = useState(() => (adding ? [{ product: "", qty: "1", price: "" }] : []));
  const [shipping, setShipping] = useState(money(shippingCents));
  const cents = (text: string) => Math.round((Number(text) || 0) * 100);
  const total =
    lines.reduce((s, l) => s + (Number(rows[l.id].qty) || 0) * cents(rows[l.id].price), 0) +
    added.reduce((s, a) => s + (a.product ? (Number(a.qty) || 0) * cents(a.price) : 0), 0) +
    cents(shipping);

  return (
    <form
      action={action}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-4 text-sm"
    >
      <input type="hidden" name="orderId" value={orderId} />
      <section className="card space-y-2 p-4">
        <h2 className="font-semibold">Items</h2>
        {lines.map((l) => (
          <div key={l.id} className="flex flex-wrap items-end gap-2 border-t border-zinc-100 pt-2">
            <p className="min-w-0 flex-1 basis-48 break-words">
              <span className="font-medium">{l.modelNumber}</span> {l.description}
            </p>
            <label>
              <span className="label">Qty (0 removes)</span>
              <input name={`line_${l.id}_qty`} inputMode="numeric" value={rows[l.id].qty} onChange={(e) => setRows({ ...rows, [l.id]: { ...rows[l.id], qty: e.target.value } })} className="input w-28 text-right" />
            </label>
            <label>
              <span className="label">Price</span>
              <input name={`line_${l.id}_price`} inputMode="decimal" value={rows[l.id].price} onChange={(e) => setRows({ ...rows, [l.id]: { ...rows[l.id], price: e.target.value } })} className="input w-28 text-right" />
            </label>
          </div>
        ))}
        {added.map((a, i) => {
          const change = (patch: Partial<typeof a>) => setAdded(added.map((x, n) => (n === i ? { ...x, ...patch } : x)));
          return (
            <div key={i} className="flex flex-wrap items-end gap-2 border-t border-zinc-100 pt-2">
              <label className="min-w-0 flex-1 basis-48">
                <span className="label">Add product</span>
                <select
                  name={`add_${i}_product`}
                  value={a.product}
                  onChange={(e) => {
                    const c = choices.find((x) => x.id === e.target.value);
                    change({ product: e.target.value, price: c ? money(c.listPriceCents) : "" });
                  }}
                  className="input"
                >
                  <option value="">Choose…</option>
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.modelNumber} — {c.description}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="label">Qty</span>
                <input name={`add_${i}_qty`} inputMode="numeric" value={a.qty} onChange={(e) => change({ qty: e.target.value })} className="input w-28 text-right" />
              </label>
              <label>
                <span className="label">Price</span>
                <input name={`add_${i}_price`} inputMode="decimal" value={a.price} onChange={(e) => change({ price: e.target.value })} className="input w-28 text-right" />
              </label>
            </div>
          );
        })}
        {added.length < 20 && (
          <button type="button" onClick={() => setAdded([...added, { product: "", qty: "1", price: "" }])} className="btn-secondary">
            + Add item
          </button>
        )}
      </section>
      <section className="card p-4">
        <label className="block max-w-xs">
          <span className="label">Shipping ($)</span>
          <input name="shipping" inputMode="decimal" value={shipping} onChange={(e) => setShipping(e.target.value)} className="input" />
        </label>
      </section>
      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-zinc-200 bg-white p-3">
        <button disabled={pending} className="btn-primary">
          {pending ? "Saving…" : "Save changes"}
        </button>
        <span className="font-semibold">Total {formatMoney(total)}</span>
        {state.error && <span role="alert" className="text-red-700">{state.error}</span>}
      </div>
    </form>
  );
}
