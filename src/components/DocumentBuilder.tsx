"use client";

import { startTransition, useActionState, useState } from "react";
import Link from "next/link";
import { createDocument, type SalesState } from "@/app/sales";
import { documentTotals, lineNet, PAYMENT_METHODS } from "@/lib/documents";
import { formatMoney } from "@/lib/money";
import { TERMS_DAYS, termsLabel } from "@/lib/terms";

/* The quote and invoice entry screen, laid out like the POS's. */

type Choice = {
  ref: string;
  modelNumber: string;
  sku: string;
  description: string;
  priceCents: number;
  source: string;
  onHand: number | null;
  /** The vendor's stock by warehouse; null for the dealer's own products. */
  vendorStock: { warehouse: string; available: number; onOrder: number; eta: string | null }[] | null;
};

type Customer = { id: string; name: string; company: string; email: string; phone: string; address: string };

type Line = {
  key: number;
  choice: Choice | null;
  model: string;
  description: string;
  qty: string;
  price: string;
  discount: string;
  mode: "$" | "%";
};

const input = "w-full min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";
const card = "space-y-3 rounded-lg border border-zinc-200 bg-white p-4";
const primary = "rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";
/** Column widths on a wide screen; on a phone each line stacks. */
const columns = "md:grid md:grid-cols-[9rem_minmax(12rem,1fr)_5rem_7rem_9rem_7rem_2rem] md:items-start md:gap-2";
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

const blank = (key: number): Line => ({ key, choice: null, model: "", description: "", qty: "1", price: "", discount: "", mode: "$" });
const cents = (text: string) => Math.round((Number(text.replace(/[$,]/g, "")) || 0) * 100);

/** A line's numbers, in the shape the totals use. */
function amounts(l: Line) {
  const quantity = Math.max(0, Math.trunc(Number(l.qty) || 0));
  const unitPriceCents = cents(l.price);
  const off = Number(l.discount) || 0;
  const discountCents = l.mode === "%" ? Math.round((quantity * unitPriceCents * off) / 100) : Math.round(off * 100);
  return { quantity, unitPriceCents, discountCents };
}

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

/** A saved document, being changed. */
export type Editing = {
  customerId: string;
  shipAddress: string;
  date: string;
  terms: number;
  shipping: string;
  ccFee: string;
  tax: string;
  note: string;
  lines: { choice: Choice; qty: number; price: string; discount: string }[];
  /** Opened with "Add items". */
  adding: boolean;
};

export function DocumentBuilder({
  editing,
  id,
  kind,
  customers,
  choices,
  today,
  defaultTax,
}: {
  editing?: Editing;
  id: string;
  kind: "QUOTE" | "INVOICE";
  customers: Customer[];
  choices: Choice[];
  today: string;
  defaultTax: string;
}) {
  const [state, action, pending] = useActionState<SalesState, FormData>(createDocument, {});
  const [customerId, setCustomerId] = useState(editing?.customerId ?? "");
  const [cust, setCust] = useState({ name: "", company: "", email: "", phone: "", address: "" });
  const [shipDifferent, setShipDifferent] = useState(!!editing?.shipAddress);
  const [shipAddress, setShipAddress] = useState(editing?.shipAddress ?? "");
  const [date, setDate] = useState(editing?.date ?? today);
  const [terms, setTerms] = useState(String(editing?.terms ?? 0));
  const [lines, setLines] = useState<Line[]>(() => {
    if (!editing) return [blank(1), blank(2), blank(3)];
    const saved: Line[] = editing.lines.map((l, i) => ({
      key: i + 1, choice: l.choice, model: l.choice.modelNumber, description: l.choice.description,
      qty: String(l.qty), price: l.price, discount: l.discount, mode: "$",
    }));
    return editing.adding ? [...saved, blank(saved.length + 1), blank(saved.length + 2)] : saved;
  });
  const [searching, setSearching] = useState<{ key: number; field: "model" | "description" } | null>(null);
  const [shipping, setShipping] = useState(editing?.shipping ?? "");
  const [ccFee, setCcFee] = useState(editing?.ccFee ?? "");
  const [tax, setTax] = useState(editing?.tax ?? defaultTax);
  const [method, setMethod] = useState("Cash");
  const [received, setReceived] = useState("");
  const [note, setNote] = useState(editing?.note ?? "");

  const change = (key: number, patch: Partial<Line>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pick = (key: number, c: Choice) => {
    change(key, {
      choice: c,
      model: c.modelNumber,
      description: c.description,
      price: c.priceCents ? (c.priceCents / 100).toFixed(2) : "",
    });
    setSearching(null);
  };
  const addLines = () => setLines((all) => [...all, ...Array.from({ length: 5 }, (_, i) => blank((all.at(-1)?.key ?? 0) + i + 1))]);
  const matches = (text: string, field: "model" | "description") => {
    const needle = text.trim().toLowerCase();
    if (!needle) return [];
    return choices.filter((c) => (field === "model" ? `${c.modelNumber} ${c.sku}` : `${c.description} ${c.modelNumber} ${c.sku}`).toLowerCase().includes(needle)).slice(0, 12);
  };

  // Lines with a product chosen are the ones sent, numbered from 0.
  const chosen = lines.filter((l) => l.choice);
  const unfinished = lines.some((l) => !l.choice && (l.model.trim() || l.description.trim()));
  const totals = documentTotals(chosen.map(amounts), cents(tax), cents(shipping), cents(ccFee));
  const existing = customers.find((c) => c.id === customerId);

  const search = (l: Line, field: "model" | "description") => (
    <div className="relative min-w-0">
      <input
        value={l[field]}
        onChange={(e) => {
          change(l.key, { [field]: e.target.value, choice: null });
          setSearching({ key: l.key, field });
        }}
        onFocus={() => setSearching({ key: l.key, field })}
        onBlur={() => setSearching(null)}
        // Enter takes the first match instead of saving.
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          const first = matches(l[field], field)[0];
          if (first) pick(l.key, first);
        }}
        placeholder={field === "model" ? "Model #" : "Search products…"}
        autoFocus={field === "model" && !!editing?.adding && l.key === editing.lines.length + 1}
        aria-label={field === "model" ? "Model number" : "Description"}
        className={input}
      />
      {!l.choice && searching?.key === l.key && searching.field === field && l[field].trim() && (
        <ul
          className={`absolute left-0 z-10 mt-1 max-h-72 overflow-y-auto rounded-md border border-zinc-300 bg-white shadow-lg ${field === "model" ? "w-full md:w-96" : "w-full"}`}
        >
          {matches(l[field], field).map((c) => (
            <li key={c.ref}>
              <button
                type="button"
                // Keeps the box focused so the click lands before it closes.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(l.key, c)}
                className="w-full px-3 py-2 text-left text-sm hover:bg-zinc-50"
              >
                <span className="font-medium">{c.modelNumber}</span> {c.description}
                <span className="block text-zinc-500">
                  {c.source} · {c.onHand === null ? "not in your inventory" : `you have ${c.onHand}`}
                </span>
                <VendorStock stock={c.vendorStock} />
              </button>
            </li>
          ))}
          {matches(l[field], field).length === 0 && <li className="px-3 py-2 text-sm text-zinc-500">No matching product.</li>}
        </ul>
      )}
    </div>
  );

  const label = (text: string) => <span className="text-xs text-zinc-500 md:hidden">{text}</span>;

  return (
    <form
      action={action}
      // Submitting this way stops React clearing the fields after an error.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-4 text-sm"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      {editing && <input type="hidden" name="mode" value="edit" />}

      <section className={card}>
        <h3 className="font-semibold">Customer</h3>
        <select
          name="customerId"
          value={customerId}
          onChange={(e) => setCustomerId(e.target.value)}
          aria-label="Customer"
          className={`${input} max-w-md`}
        >
          <option value="">New customer (type below)</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.company ? `${c.company} (${c.name})` : c.name}
            </option>
          ))}
        </select>
        {existing ? (
          <p className="text-zinc-500">{[existing.company, existing.name, existing.address, existing.phone, existing.email].filter(Boolean).join(" · ")}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["custName", "name", "Name *"],
                ["custCompany", "company", "Company"],
                ["custEmail", "email", "Email"],
                ["custPhone", "phone", "Phone"],
                ["custAddress", "address", "Address"],
              ] as const
            ).map(([name, key, text]) => (
              <label key={name} className={key === "address" ? "sm:col-span-2" : ""}>
                {text}
                <input name={name} value={cust[key]} onChange={(e) => setCust({ ...cust, [key]: e.target.value })} type={key === "email" ? "email" : "text"} className={input} />
              </label>
            ))}
          </div>
        )}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={shipDifferent} onChange={(e) => setShipDifferent(e.target.checked)} />
          Shipping address is different
        </label>
        {shipDifferent && <input name="shipAddress" value={shipAddress} onChange={(e) => setShipAddress(e.target.value)} placeholder="Ship-to address" aria-label="Ship-to address" className={input} />}
        <div className="flex flex-wrap gap-3">
          <label>
            {kind === "QUOTE" ? "Quote date" : "Invoice date"}
            <input type="date" name="invoiceDate" value={date} onChange={(e) => setDate(e.target.value)} className={input} />
          </label>
          {kind === "INVOICE" && (
            <label>
              Terms
              <select name="terms" value={terms} onChange={(e) => setTerms(e.target.value)} className={input}>
                {TERMS_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {termsLabel(d)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </section>

      <section className={card}>
        <h3 className="font-semibold">Items</h3>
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
        <div className={`hidden text-xs font-semibold uppercase text-zinc-400 ${columns}`}>
          <span>Model #</span>
          <span>Description</span>
          <span className="text-right">Qty</span>
          <span className="text-right">Price</span>
          <span className="text-right">Discount</span>
          <span className="text-right">Amount</span>
          <span />
        </div>
        <ul className="divide-y divide-zinc-100">
          {lines.map((l) => {
            const i = chosen.indexOf(l);
            const named = (name: string) => (i < 0 ? undefined : `line_${i}_${name}`);
            return (
              <li key={l.key} className="py-2">
                <div className={`grid grid-cols-2 gap-2 ${columns}`}>
                  {i >= 0 && <input type="hidden" name={named("ref")} value={l.choice!.ref} />}
                  <div className="col-span-2 md:col-span-1">{search(l, "model")}</div>
                  <div className="col-span-2 md:col-span-1">{search(l, "description")}</div>
                  <label>
                    {label("Qty")}
                    <input name={named("qty")} type="number" min={1} step={1} value={l.qty} onChange={(e) => change(l.key, { qty: e.target.value })} aria-label="Quantity" className={`${input} text-right`} />
                  </label>
                  <label>
                    {label("Price ($)")}
                    <input name={named("price")} inputMode="decimal" placeholder="0.00" value={l.price} onChange={(e) => change(l.key, { price: e.target.value })} aria-label="Price" className={`${input} text-right`} />
                  </label>
                  <div>
                    {label("Discount")}
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => change(l.key, { mode: l.mode === "$" ? "%" : "$" })}
                        aria-label={`Discount in ${l.mode === "$" ? "dollars" : "percent"}; click to switch`}
                        className="w-9 shrink-0 rounded-md bg-indigo-600 text-white"
                      >
                        {l.mode}
                      </button>
                      <input name={named("disc")} inputMode="decimal" placeholder="0" value={l.discount} onChange={(e) => change(l.key, { discount: e.target.value })} aria-label="Discount" className={`${input} text-right`} />
                    </div>
                    {i >= 0 && <input type="hidden" name={named("mode")} value={l.mode} />}
                  </div>
                  <p className="self-center text-right font-medium">
                    {label("Amount ")}
                    {formatMoney(lineNet(amounts(l)))}
                  </p>
                  <button
                    type="button"
                    onClick={() => setLines((all) => (all.length > 1 ? all.filter((x) => x.key !== l.key) : [blank(l.key + 1)]))}
                    aria-label="Remove line"
                    className="col-span-2 justify-self-end px-2 py-2 text-red-600 md:col-span-1"
                  >
                    ✕
                  </button>
                </div>
                {l.choice && (
                  <p className="text-zinc-500">
                    {l.choice.source}
                    {l.choice.onHand !== null && ` · you have ${l.choice.onHand}`}
                    {kind === "INVOICE" && l.choice.onHand !== null && Number(l.qty) > l.choice.onHand && <span className="text-red-700"> (not enough in your inventory)</span>}
                    <VendorStock stock={l.choice.vendorStock} />
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={addLines} className="rounded-md border border-zinc-300 px-3 py-2">
          + Add 5 lines
        </button>
      </section>

      <section className={card}>
        <h3 className="font-semibold">Shipping &amp; tax</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <label>
            Shipping ($)
            <input name="shipping" inputMode="decimal" placeholder="0.00" value={shipping} onChange={(e) => setShipping(e.target.value)} className={input} />
          </label>
          <label>
            Tax %
            <input name="tax" inputMode="decimal" placeholder="0" value={tax} onChange={(e) => setTax(e.target.value)} className={input} />
          </label>
          <label>
            CC processing fee %
            <input name="ccFee" inputMode="decimal" placeholder="0" value={ccFee} onChange={(e) => setCcFee(e.target.value)} className={input} />
          </label>
        </div>
        {totals && (
          <dl className="space-y-1">
            {(
              [
                ["Items", totals.subtotalCents],
                totals.discountCents > 0 && ["Discount", -totals.discountCents],
                cents(shipping) > 0 && ["Shipping", cents(shipping)],
                ["Tax", totals.taxCents],
                totals.ccFeeCents > 0 && ["Card fee", totals.ccFeeCents],
              ].filter(Boolean) as [string, number][]
            ).map(([name, value]) => (
              <div key={name} className="flex justify-between text-zinc-500">
                <dt>{name}</dt>
                <dd>{formatMoney(value)}</dd>
              </div>
            ))}
            <div className="flex justify-between border-t border-zinc-200 pt-1 text-base font-semibold">
              <dt>Total</dt>
              <dd>{formatMoney(totals.totalCents)}</dd>
            </div>
          </dl>
        )}
      </section>

      {kind === "INVOICE" && !editing && (
        <section className={card}>
          <h3 className="font-semibold">Payment</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              Method
              <select name="method" value={method} onChange={(e) => setMethod(e.target.value)} className={input}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <label>
              Amount received
              <input name="received" inputMode="decimal" placeholder="0.00" value={received} onChange={(e) => setReceived(e.target.value)} className={input} />
              <span className="text-zinc-500">
                Leave blank if nothing was received.{" "}
                {totals && totals.totalCents > 0 && (
                  <button type="button" onClick={() => setReceived((totals.totalCents / 100).toFixed(2))} className="text-indigo-600 underline">
                    Paid in full
                  </button>
                )}
              </span>
            </label>
          </div>
        </section>
      )}

      <section className={card}>
        <label className="block">
          Note (printed on the PDF)
          <textarea name="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={input} />
        </label>
      </section>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-zinc-200 bg-white p-3">
        <button disabled={pending || !chosen.length || unfinished} className={primary}>
          {pending ? "Saving…" : editing ? "Save changes" : kind === "QUOTE" ? "Save quote" : "Save invoice"}
        </button>
        <span className="font-semibold">{totals && `Total ${formatMoney(totals.totalCents)}`}</span>
        {unfinished && <span className="text-amber-700">Pick a product from the list on each line you&apos;ve typed in.</span>}
        {state.error && <span role="alert" className="text-red-700">{state.error}</span>}
      </div>
    </form>
  );
}
