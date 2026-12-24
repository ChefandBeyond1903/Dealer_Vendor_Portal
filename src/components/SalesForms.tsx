"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { convertQuote, createDocument, saveCustomer, type SalesState } from "@/app/sales";
import { documentTotals } from "@/lib/documents";
import { formatMoney } from "@/lib/money";

const input = "mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";
const primary = "rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";

export function CustomerForm({ customer }: { customer?: { id: string; name: string; email: string; phone: string; address: string } }) {
  const [state, action, pending] = useActionState<SalesState, FormData>(saveCustomer, {});
  const v = state.values ?? customer ?? { name: "", email: "", phone: "", address: "" };
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      {customer && <input type="hidden" name="id" value={customer.id} />}
      {(["name", "email", "phone", "address"] as const).map((field) => (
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

type Choice = {
  ref: string;
  modelNumber: string;
  description: string;
  priceCents: number;
  source: string;
  onHand: number | null;
  /** The vendor's stock by warehouse; null for the dealer's own products. */
  vendorStock: { warehouse: string; available: number; onOrder: number; eta: string | null }[] | null;
};

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

/** How many the vendor has, in total and in each warehouse. */
function VendorStock({ stock }: { stock: Choice["vendorStock"] }) {
  if (!stock) return null;
  const total = stock.reduce((sum, s) => sum + s.available, 0);
  const detail = stock.map((s) => {
    const coming = s.onOrder ? `, ${s.onOrder} on order${s.eta ? ` due ${day.format(new Date(s.eta))}` : ""}` : "";
    return `${s.warehouse}: ${s.available}${coming}`;
  });
  return (
    <span className={`block ${total ? "text-green-700" : "text-red-700"}`}>
      Vendor has {total} available{detail.length > 0 && ` (${detail.join("; ")})`}
    </span>
  );
}
type Line = { key: number; choice: Choice; qty: string; price: string };

export function DocumentBuilder({
  id,
  kind,
  customers,
  choices,
}: {
  id: string;
  kind: "QUOTE" | "INVOICE";
  customers: { id: string; name: string }[];
  choices: Choice[];
}) {
  const [state, action, pending] = useActionState<SalesState, FormData>(createDocument, {});
  const [customerId, setCustomer] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [tax, setTax] = useState("");
  const [note, setNote] = useState("");

  const needle = search.trim().toLowerCase();
  const found = needle
    ? choices.filter((c) => `${c.modelNumber} ${c.description}`.toLowerCase().includes(needle)).slice(0, 20)
    : [];
  const add = (choice: Choice) => {
    const price = choice.priceCents ? (choice.priceCents / 100).toFixed(2) : "";
    setLines((all) => [...all, { key: (all.at(-1)?.key ?? 0) + 1, choice, qty: "1", price }]);
    setSearch("");
  };
  const change = (key: number, patch: Partial<Line>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const totals = documentTotals(
    lines.map((l) => ({ quantity: Math.trunc(Number(l.qty) || 0), unitPriceCents: Math.round((Number(l.price) || 0) * 100) })),
    Math.round((Number(tax) || 0) * 100),
  );

  return (
    <form
      action={action}
      // Submitting this way stops React clearing the fields after an error.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-3 text-sm"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      <label className="block max-w-sm">
        Customer
        <select name="customerId" required value={customerId} onChange={(e) => setCustomer(e.target.value)} className={input}>
          <option value="">Choose a customer…</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {customers.length === 0 && (
        <p>
          <Link href="/dealer/customers" className="text-indigo-600 underline">
            Add a customer
          </Link>{" "}
          first.
        </p>
      )}
      {choices.length === 0 && (
        <p className="rounded bg-amber-50 px-3 py-2 text-amber-800">
          You have no products to add yet. Add one in{" "}
          <Link href="/dealer/inventory/new" className="underline">
            My inventory
          </Link>
          , or{" "}
          <Link href="/dealer" className="underline">
            ask a vendor for access
          </Link>{" "}
          and wait for their approval.
        </p>
      )}
      <div>
        <label className="block">
          Add a product
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            // Enter picks the first match rather than saving the document.
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (found[0]) add(found[0]);
            }}
            placeholder="Search model number or description"
            className={input}
          />
        </label>
        {needle && (
          <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200">
            {found.map((c) => (
              <li key={c.ref}>
                <button type="button" onClick={() => add(c)} className="w-full px-3 py-2 text-left hover:bg-zinc-50">
                  <span className="font-medium">{c.modelNumber}</span> {c.description}
                  <span className="block text-zinc-500">
                    {c.source} · {c.onHand === null ? "not in your inventory" : `you have ${c.onHand}`}
                  </span>
                  <VendorStock stock={c.vendorStock} />
                </button>
              </li>
            ))}
            {found.length === 0 && <li className="px-3 py-2 text-zinc-500">No matching product.</li>}
          </ul>
        )}
      </div>
      <ul className="divide-y divide-zinc-100">
        {lines.map((l, i) => (
          <li key={l.key} className="flex flex-wrap items-end gap-2 py-2">
            <input type="hidden" name={`line_${i}_ref`} value={l.choice.ref} />
            <div className="min-w-0 flex-1 basis-56 break-words">
              <p className="font-medium">{l.choice.modelNumber}</p>
              <p>{l.choice.description}</p>
              <VendorStock stock={l.choice.vendorStock} />
              {kind === "INVOICE" && l.choice.onHand !== null && Number(l.qty) > l.choice.onHand && (
                <p className="text-red-700">Only {l.choice.onHand} on hand.</p>
              )}
            </div>
            <label className="w-20">
              Qty
              <input name={`line_${i}_qty`} type="number" min={1} step={1} required value={l.qty} onChange={(e) => change(l.key, { qty: e.target.value })} className={input} />
            </label>
            <label className="w-28">
              Price ($)
              <input name={`line_${i}_price`} inputMode="decimal" required value={l.price} onChange={(e) => change(l.key, { price: e.target.value })} className={input} />
            </label>
            <button type="button" onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))} aria-label={`Remove ${l.choice.modelNumber}`} className="px-2 py-2 text-red-600">
              ✕
            </button>
          </li>
        ))}
      </ul>
      <label className="block w-32">
        Tax %
        <input name="tax" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} className={input} />
      </label>
      <label className="block">
        Note (printed on the PDF)
        <textarea name="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={input} />
      </label>
      {totals && (
        <p className="font-semibold">
          Subtotal {formatMoney(totals.subtotalCents)} · Tax {formatMoney(totals.taxCents)} · Total {formatMoney(totals.totalCents)}
        </p>
      )}
      {state.error && <p role="alert" className="text-red-700">{state.error}</p>}
      <button disabled={pending || !lines.length} className={primary}>
        {pending ? "Saving…" : kind === "QUOTE" ? "Save quote" : "Save invoice"}
      </button>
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
