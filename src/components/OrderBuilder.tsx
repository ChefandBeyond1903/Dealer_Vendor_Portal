"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { placeOrder, type OrderState } from "@/app/orders";
import { formatMoney } from "@/lib/money";
import { estimateShipping, formatLevel, type Rule } from "@/lib/shipping";

type Product = {
  id: string;
  modelNumber: string;
  description: string;
  netCostCents: number;
  stock: Record<string, { available: number; onOrder: number; eta: string | null }>;
};

const control = "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export function OrderBuilder({
  id,
  vendorId,
  warehouses,
  products,
  shipping,
  initial,
}: {
  id: string;
  vendorId: string;
  warehouses: { id: string; name: string }[];
  products: Product[];
  shipping: Rule | null;
  initial: { warehouseId: string; note: string; quantities: Record<string, string> };
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState<OrderState, FormData>(placeOrder, {});
  const [warehouseId, setWarehouse] = useState(initial.warehouseId || warehouses[0]?.id || "");
  const [quantities, setQuantities] = useState(initial.quantities);
  const [note, setNote] = useState(initial.note);
  const [filter, setFilter] = useState("");

  // Keeps the vendor's stock and prices current while the order is being built.
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(timer);
  }, [router]);

  const chosen = products.map((p) => ({ p, n: Math.max(0, Math.trunc(Number(quantities[p.id]) || 0)) })).filter((l) => l.n);
  const units = chosen.reduce((sum, l) => sum + l.n, 0);
  const subtotal = chosen.reduce((sum, l) => sum + l.n * l.p.netCostCents, 0);
  const freight = units ? estimateShipping(shipping, units, subtotal) : null;
  const short = chosen.filter((l) => l.n > (l.p.stock[warehouseId]?.available ?? 0));
  const total = subtotal + (freight?.shippingCents ?? 0);
  const needle = filter.trim().toLowerCase();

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
      className="space-y-3 text-sm"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="vendorId" value={vendorId} />
      <input type="hidden" name="expectedTotal" value={total} />
      <label className="block max-w-sm">
        Ship from warehouse
        <select name="warehouseId" value={warehouseId} onChange={(e) => setWarehouse(e.target.value)} className={control}>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </label>
      <input
        type="search"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        placeholder="Filter products"
        aria-label="Filter products"
        className={control}
      />
      {/* Enter in a quantity box must not send the order. */}
      <button type="submit" name="intent" value="save" className="hidden" tabIndex={-1} aria-hidden />
      <ul className="divide-y divide-zinc-100">
        {products.map((p) => {
          const s = p.stock[warehouseId];
          const over = (Number(quantities[p.id]) || 0) > (s?.available ?? 0);
          const hidden = needle && !`${p.modelNumber} ${p.description}`.toLowerCase().includes(needle);
          return (
            <li key={p.id} className={hidden ? "hidden" : "flex flex-wrap items-start gap-2 py-2"}>
              <div className="min-w-0 flex-1 basis-56 break-words">
                <p className="font-medium">{p.modelNumber}</p>
                <p>{p.description}</p>
                <p className="text-zinc-500">
                  Your cost <span className="text-zinc-900">{formatMoney(p.netCostCents)}</span> ·{" "}
                  <span className={over ? "text-red-700" : "text-zinc-900"}>{s?.available ?? 0} available</span>
                  {!!s?.onOrder && ` · ${s.onOrder} on order${s.eta ? `, expected ${day.format(new Date(s.eta))}` : ""}`}
                </p>
              </div>
              <label className="w-20 text-xs text-zinc-500">
                Quantity
                <input
                  name={`qty_${p.id}`}
                  aria-label={`Quantity of ${p.modelNumber}`}
                  type="number"
                  min={0}
                  step={1}
                  value={quantities[p.id] ?? ""}
                  onChange={(e) => setQuantities({ ...quantities, [p.id]: e.target.value })}
                  className={`${control} mt-1 px-2 py-1.5 text-zinc-900`}
                />
              </label>
            </li>
          );
        })}
      </ul>
      <label className="block">
        Note to vendor (optional)
        <textarea name="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={control} />
      </label>
      <div className="sticky bottom-0 space-y-1 border-t border-zinc-200 bg-white py-3" aria-live="polite">
        <p>
          {formatLevel("QUANTITY", units)} · Subtotal {formatMoney(subtotal)} · Freight{" "}
          {!freight ? "—" : freight.shippingCents === null ? "to be confirmed" : freight.shippingCents === 0 ? "free" : formatMoney(freight.shippingCents)}
        </p>
        <p className="font-semibold">Total {formatMoney(total)}</p>
        {freight?.basis && !!freight.remaining && (
          <p className="text-amber-700">Add {formatLevel(freight.basis, freight.remaining)} more to get free freight.</p>
        )}
        {short.length > 0 && (
          <p className="text-red-700">Not enough stock for {short.map((l) => l.p.modelNumber).join(", ")} in this warehouse.</p>
        )}
        {state.error && (
          <p role="alert" className="text-red-700">
            {state.error}
          </p>
        )}
        <div className="flex gap-2">
          <button name="intent" value="save" disabled={pending} className="rounded-md border border-zinc-300 px-4 py-2 disabled:opacity-50">
            Save
          </button>
          <button name="intent" value="send" disabled={pending || short.length > 0} className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-50">
            {pending ? "Working…" : "Save and Send"}
          </button>
        </div>
      </div>
    </form>
  );
}
