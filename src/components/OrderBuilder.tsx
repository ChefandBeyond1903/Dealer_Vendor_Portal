"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useState } from "react";
import { placeOrder, type OrderState } from "@/app/orders";
import { formatMoney } from "@/lib/money";
import { estimateShipping, formatLevel, type Rule } from "@/lib/shipping";
import { termsLabel } from "@/lib/terms";

/* The purchase order screen, laid out like the POS's. */

type Product = {
  id: string;
  modelNumber: string;
  sku: string;
  description: string;
  netCostCents: number;
  stock: Record<string, { available: number; onOrder: number; eta: string | null }>;
};

/** What the screen shows about the dealer writing the order. */
export type Buyer = {
  name: string;
  address: string;
  createdBy: string;
  today: string;
  customers: { id: string; name: string; company: string; address: string; phone: string }[];
};

type Line = { key: number; productId: string; text: string; quantity: string; project: string };

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const blank = (key: number): Line => ({ key, productId: "", text: "", quantity: "1", project: "" });
const columns = "md:grid md:grid-cols-[1.5rem_11rem_minmax(12rem,1fr)_5rem_7rem_7rem_11rem_2rem] md:items-start md:gap-2";
const readOnly = "input bg-zinc-50";

export function OrderBuilder({
  id,
  vendorId,
  vendorName,
  termsDays,
  number,
  warehouses,
  products,
  shipping,
  buyer,
  initial,
  documentId,
}: {
  /** The invoice being ordered for. */
  documentId?: string;
  id: string;
  vendorId: string;
  vendorName: string;
  termsDays: number;
  /** Set once the draft has been saved. */
  number?: number;
  warehouses: { id: string; name: string }[];
  products: Product[];
  shipping: Rule | null;
  buyer: Buyer;
  initial: {
    warehouseId: string;
    note: string;
    shipTo?: string;
    shipVia?: string;
    memo?: string;
    lines: { productId: string; quantity: number; project: string }[];
  };
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState<OrderState, FormData>(placeOrder, {});
  const [warehouseId, setWarehouse] = useState(initial.warehouseId || warehouses[0]?.id || "");
  const [shipTo, setShipTo] = useState(initial.shipTo || [buyer.name, buyer.address].filter(Boolean).join("\n"));
  const [shipVia, setShipVia] = useState(initial.shipVia ?? "");
  const [note, setNote] = useState(initial.note);
  const [memo, setMemo] = useState(initial.memo ?? "");
  const [searching, setSearching] = useState<number | null>(null);
  const [lines, setLines] = useState<Line[]>(() => {
    const saved = initial.lines
      .filter((l) => products.some((p) => p.id === l.productId))
      .map((l, i) => ({
        key: i + 1,
        productId: l.productId,
        text: products.find((p) => p.id === l.productId)!.modelNumber,
        quantity: String(l.quantity),
        project: l.project,
      }));
    return saved.length ? saved : [blank(1), blank(2), blank(3)];
  });

  // Keeps the vendor's stock and prices current while the order is being built.
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(timer);
  }, [router]);

  const productOf = (l: Line) => products.find((p) => p.id === l.productId);
  const quantityOf = (l: Line) => Math.max(0, Math.trunc(Number(l.quantity) || 0));
  const chosen = lines.flatMap((l) => {
    const p = productOf(l);
    const n = quantityOf(l);
    return p && n ? [{ p, n }] : [];
  });
  const units = chosen.reduce((sum, l) => sum + l.n, 0);
  const subtotal = chosen.reduce((sum, l) => sum + l.n * l.p.netCostCents, 0);
  const freight = units ? estimateShipping(shipping, units, subtotal) : null;
  const total = subtotal + (freight?.shippingCents ?? 0);
  const short = chosen.filter((l) => l.n > (l.p.stock[warehouseId]?.available ?? 0));
  const unfinished = lines.some((l) => !l.productId && l.text.trim());

  const change = (key: number, patch: Partial<Line>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const nextKey = (all: Line[]) => Math.max(0, ...all.map((l) => l.key)) + 1;
  // A product goes on an order once, so ones already there aren't offered.
  const matches = (text: string) => {
    const needle = text.trim().toLowerCase();
    if (!needle) return [];
    return products
      .filter((p) => !lines.some((l) => l.productId === p.id) && `${p.modelNumber} ${p.sku} ${p.description}`.toLowerCase().includes(needle))
      .slice(0, 12);
  };
  const pick = (key: number, p: Product) => {
    change(key, { productId: p.id, text: p.modelNumber });
    setSearching(null);
  };
  const stockText = (p: Product) => {
    const s = p.stock[warehouseId];
    const coming = s?.onOrder ? `, ${s.onOrder} on order${s.eta ? ` due ${day.format(new Date(s.eta))}` : ""}` : "";
    return `${s?.available ?? 0} available${coming}`;
  };
  const label = (t: string) => <span className="text-xs text-zinc-500 md:hidden">{t}</span>;

  return (
    <form
      action={action}
      // Submitting this way stops React clearing the fields after the action.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        if (data.get("intent") === "send" && !confirm(`Send this order for ${formatMoney(total)}?`)) return;
        startTransition(() => action(data));
      }}
      // Enter in a box must not send the order.
      onKeyDown={(e) => e.key === "Enter" && e.target instanceof HTMLInputElement && e.preventDefault()}
      className="space-y-4 text-sm"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="vendorId" value={vendorId} />
      {documentId && <input type="hidden" name="documentId" value={documentId} />}
      <input type="hidden" name="expectedTotal" value={total} />

      <section className="card p-4">
        <div className="grid gap-4 md:grid-cols-[2fr_1fr] md:items-start">
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="label">Vendor</span>
              <input readOnly value={vendorName} className={readOnly} />
            </label>
            <label>
              <span className="label">Ship from warehouse *</span>
              <select name="warehouseId" value={warehouseId} onChange={(e) => setWarehouse(e.target.value)} className="input">
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-zinc-400">Amount</p>
            <p className="text-3xl font-bold">{formatMoney(total)}</p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <label>
            <span className="label">Mailing address</span>
            <textarea readOnly rows={4} value={[buyer.name, buyer.address].filter(Boolean).join("\n")} className={readOnly} />
            <span className="mt-0.5 block text-[11px] text-zinc-400">
              From your <Link href="/settings" className="underline">settings</Link>.
            </span>
          </label>
          <div>
            <span className="label">Ship to</span>
            <select
              value=""
              onChange={(e) => {
                const c = buyer.customers.find((x) => x.id === e.target.value);
                setShipTo((c ? [c.company || c.name, c.company && c.name, c.address, c.phone] : [buyer.name, buyer.address]).filter(Boolean).join("\n"));
              }}
              aria-label="Fill in the ship-to address"
              className="input mb-2"
            >
              <option value="" disabled>
                Select your business or a customer…
              </option>
              <option value="self">{buyer.name}</option>
              {buyer.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company ? `${c.company} (${c.name})` : c.name}
                </option>
              ))}
            </select>
            <textarea name="shipTo" rows={4} value={shipTo} onChange={(e) => setShipTo(e.target.value)} placeholder="Business name, contact, phone, address" aria-label="Ship to" className="input" />
          </div>
          <div className="grid grid-cols-2 content-start gap-3">
            <label>
              <span className="label">Purchase Order date</span>
              <input readOnly value={buyer.today} className={readOnly} />
            </label>
            <label>
              <span className="label">Terms</span>
              <input readOnly value={termsLabel(termsDays)} className={readOnly} />
            </label>
            <label>
              <span className="label">Ship Via</span>
              <input name="shipVia" value={shipVia} onChange={(e) => setShipVia(e.target.value)} className="input" />
            </label>
            <label>
              <span className="label">PO no.</span>
              <input readOnly value={number ?? "Given when saved"} className={readOnly} />
            </label>
            <label>
              <span className="label">Created by</span>
              <input readOnly value={buyer.createdBy} className={readOnly} />
            </label>
          </div>
        </div>
      </section>

      <section className="card p-4">
        <h2 className="mb-2 font-semibold">Item details</h2>
        <div className={`hidden text-xs uppercase tracking-wide text-zinc-400 ${columns}`}>
          <span>#</span>
          <span>Model #</span>
          <span>Description</span>
          <span className="text-right">Qty</span>
          <span className="text-right">Rate</span>
          <span className="text-right">Amount</span>
          <span>Customer/Project</span>
          <span />
        </div>
        <ul>
          {lines.map((l, i) => {
            const p = productOf(l);
            const over = p && quantityOf(l) > (p.stock[warehouseId]?.available ?? 0);
            return (
              <li key={l.key} className="border-t border-zinc-100 py-2">
                <div className={`grid grid-cols-2 gap-2 ${columns}`}>
                  <span className="hidden pt-2 text-zinc-400 md:block">{i + 1}</span>
                  <div className="relative col-span-2 min-w-0 md:col-span-1">
                    <input
                      value={l.text}
                      onChange={(e) => {
                        change(l.key, { text: e.target.value, productId: "" });
                        setSearching(l.key);
                      }}
                      onFocus={() => setSearching(l.key)}
                      onBlur={() => setSearching(null)}
                      // Enter takes the first match.
                      onKeyDown={(e) => {
                        const first = e.key === "Enter" && matches(l.text)[0];
                        if (first) pick(l.key, first);
                      }}
                      placeholder="Model # or name"
                      aria-label="Model number"
                      className="input"
                    />
                    {!p && searching === l.key && l.text.trim() && (
                      <ul className="absolute left-0 z-10 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-zinc-300 bg-white shadow-lg md:w-96">
                        {matches(l.text).map((m) => (
                          <li key={m.id}>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => pick(l.key, m)}
                              className="w-full px-3 py-2 text-left hover:bg-zinc-50"
                            >
                              <span className="font-medium">{m.modelNumber}</span> {m.description}
                              <span className="block text-zinc-500">
                                {formatMoney(m.netCostCents)} · {stockText(m)}
                              </span>
                            </button>
                          </li>
                        ))}
                        {matches(l.text).length === 0 && <li className="px-3 py-2 text-zinc-500">No matching product.</li>}
                      </ul>
                    )}
                  </div>
                  <p className="col-span-2 self-center md:col-span-1">
                    {p?.description}
                    {p && <span className={`block text-xs ${over ? "text-red-700" : "text-zinc-500"}`}>{stockText(p)}</span>}
                  </p>
                  <label>
                    {label("Qty")}
                    <input
                      name={p ? `qty_${p.id}` : undefined}
                      type="number"
                      min={0}
                      step={1}
                      value={l.quantity}
                      onChange={(e) => change(l.key, { quantity: e.target.value })}
                      aria-label="Quantity"
                      className="input text-right"
                    />
                  </label>
                  <p className="self-center text-right">
                    {label("Rate ")}
                    {p ? formatMoney(p.netCostCents) : "—"}
                  </p>
                  <p className="self-center text-right font-medium">
                    {label("Amount ")}
                    {formatMoney(p ? quantityOf(l) * p.netCostCents : 0)}
                  </p>
                  <input
                    name={p ? `proj_${p.id}` : undefined}
                    list="po-customers"
                    value={l.project}
                    onChange={(e) => change(l.key, { project: e.target.value })}
                    placeholder="Search customers…"
                    aria-label="Customer or project"
                    className="input"
                  />
                  <button
                    type="button"
                    onClick={() => setLines((all) => (all.length > 1 ? all.filter((x) => x.key !== l.key) : [blank(nextKey(all))]))}
                    aria-label="Delete row"
                    className="justify-self-end px-2 py-2 text-zinc-400 hover:text-red-600"
                  >
                    ✕
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <datalist id="po-customers">
          {buyer.customers.map((c) => (
            <option key={c.id} value={c.company || c.name} />
          ))}
        </datalist>
        <div className="flex flex-wrap items-start gap-2">
          <button type="button" onClick={() => setLines((all) => [...all, blank(nextKey(all))])} className="btn-secondary">
            Add lines
          </button>
          <button type="button" onClick={() => setLines([blank(1)])} className="btn-ghost">
            Clear all lines
          </button>
          <dl className="ml-auto w-full max-w-xs space-y-1.5 border-t border-zinc-200 pt-2" aria-live="polite">
            <div className="flex justify-between">
              <dt className="text-zinc-500">Items</dt>
              <dd>{formatMoney(subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Shipping cost</dt>
              <dd>
                {!freight ? "—" : freight.shippingCents === null ? "To be confirmed" : freight.shippingCents === 0 ? "Free" : formatMoney(freight.shippingCents)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-zinc-200 pt-1.5 font-semibold">
              <dt>Total</dt>
              <dd>{formatMoney(total)}</dd>
            </div>
          </dl>
        </div>
        {freight?.basis && !!freight.remaining && (
          <p className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-800">
            Add {formatLevel(freight.basis, freight.remaining)} more to get free freight from {vendorName}.
          </p>
        )}
      </section>

      <section className="card grid gap-4 p-4 md:grid-cols-2">
        <label>
          <span className="label">Your message to vendor</span>
          <textarea name="note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} className="input" />
        </label>
        <label>
          <span className="label">Memo</span>
          <textarea name="memo" rows={4} value={memo} onChange={(e) => setMemo(e.target.value)} className="input" />
          <span className="mt-0.5 block text-[11px] text-zinc-400">Only your business sees this. It isn&apos;t printed.</span>
        </label>
      </section>

      <div className="no-print sticky bottom-0 space-y-1 border-t border-zinc-200 bg-white/95 py-2.5 backdrop-blur">
        {short.length > 0 && <p className="text-red-700">Not enough stock for {short.map((l) => l.p.modelNumber).join(", ")} in this warehouse.</p>}
        {unfinished && <p className="text-amber-700">Pick a product from the list on each line you&apos;ve typed in.</p>}
        {state.error && (
          <p role="alert" className="text-red-700">
            {state.error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dealer/orders" className="btn-secondary">
            Cancel
          </Link>
          <span className="ml-auto mr-2 text-zinc-500">
            Total <span className="font-semibold text-zinc-900">{formatMoney(total)}</span>
          </span>
          <button name="intent" value="save" disabled={pending || unfinished} className="btn-secondary">
            Save
          </button>
          <button name="intent" value="send" disabled={pending || unfinished || short.length > 0} className="btn-primary">
            {pending ? "Working…" : "Save and Send"}
          </button>
        </div>
      </div>
    </form>
  );
}
