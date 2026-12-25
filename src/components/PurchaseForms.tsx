"use client";

import { startTransition, useActionState, useState } from "react";
import { createPurchase, payPurchase, receivePurchase, type PurchaseState } from "@/app/purchasing";
import { PAYMENT_METHODS } from "@/lib/documents";
import { formatMoney } from "@/lib/money";

/** Sends the form without React clearing what was typed. */
function keep(action: (data: FormData) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
}

const note = (state: PurchaseState) => (
  <>
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {state.done && <p className="text-sm text-green-700">{state.done}</p>}
  </>
);

type Product = { id: string; modelNumber: string; description: string };
const blank = { productId: "", quantity: "1", unitCost: "" };

export function PurchaseBuilder({
  id,
  warehouses,
  products,
  suppliers,
}: {
  id: string;
  warehouses: { id: string; name: string }[];
  products: Product[];
  suppliers: string[];
}) {
  const [state, action, pending] = useActionState<PurchaseState, FormData>(createPurchase, {});
  const [rows, setRows] = useState([blank, blank, blank]);
  const set = (i: number, part: Partial<typeof blank>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...part } : r)));
  const total = rows.reduce((sum, r) => sum + (r.productId ? Math.round(Number(r.unitCost || 0) * 100) * Number(r.quantity || 0) : 0), 0);
  return (
    <form action={action} onSubmit={keep(action)} className="card space-y-4 p-4 text-sm">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-3 sm:grid-cols-4">
        <label>
          <span className="label">Supplier</span>
          <input name="supplier" required list="suppliers" className="input" />
          <datalist id="suppliers">
            {suppliers.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <label>
          <span className="label">Supplier email (optional)</span>
          <input name="supplierEmail" type="email" className="input" />
        </label>
        <label>
          <span className="label">Ship to warehouse</span>
          <select name="warehouseId" className="input">
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Expected date</span>
          <input name="expectedDate" type="date" className="input" />
        </label>
      </div>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_6rem_9rem]">
            <label className="col-span-2 sm:col-span-1">
              <span className="label">Product</span>
              <select name="productId" value={r.productId} onChange={(e) => set(i, { productId: e.target.value })} className="input">
                <option value="">—</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.modelNumber} · {p.description.slice(0, 80)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label">Qty</span>
              <input name="quantity" type="number" min={1} value={r.quantity} onChange={(e) => set(i, { quantity: e.target.value })} className="input" />
            </label>
            <label>
              <span className="label">Unit cost</span>
              <input name="unitCost" inputMode="decimal" value={r.unitCost} onChange={(e) => set(i, { unitCost: e.target.value })} className="input" />
            </label>
          </div>
        ))}
        <button type="button" onClick={() => setRows([...rows, blank])} className="btn-ghost">
          + Add line
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
        <label>
          <span className="label">Note to supplier</span>
          <textarea name="note" rows={2} className="input" />
        </label>
        <label>
          <span className="label">Shipping cost</span>
          <input name="shipping" inputMode="decimal" className="input" />
        </label>
      </div>
      <p className="font-semibold">Items total {formatMoney(Number.isFinite(total) ? total : 0)}</p>
      {note(state)}
      <button disabled={pending} className="btn-primary">
        Create purchase order
      </button>
    </form>
  );
}

export function ReceiveForm({ purchaseId, today }: { purchaseId: string; today: string }) {
  const [state, action, pending] = useActionState<PurchaseState, FormData>(receivePurchase, {});
  return (
    <form action={action} onSubmit={keep(action)} className="grid gap-3 text-sm sm:grid-cols-4">
      <input type="hidden" name="purchaseId" value={purchaseId} />
      <label>
        <span className="label">Supplier&apos;s invoice #</span>
        <input name="billNumber" className="input" />
      </label>
      <label>
        <span className="label">Bill date</span>
        <input name="billDate" type="date" defaultValue={today} className="input" />
      </label>
      <label>
        <span className="label">Due date</span>
        <input name="dueDate" type="date" className="input" />
      </label>
      <div className="self-end">
        <button disabled={pending} className="btn-primary w-full">
          Receive all
        </button>
      </div>
      <div className="sm:col-span-4">{note(state)}</div>
    </form>
  );
}

export function PayForm({ purchaseId, today, paid }: { purchaseId: string; today: string; paid: boolean }) {
  const [state, action, pending] = useActionState<PurchaseState, FormData>(payPurchase, {});
  return (
    <form action={action} onSubmit={keep(action)} className="flex flex-wrap items-end gap-3 text-sm">
      <input type="hidden" name="purchaseId" value={purchaseId} />
      {!paid && (
        <>
          <label>
            <span className="label">Date paid</span>
            <input name="paidOn" type="date" required defaultValue={today} className="input" />
          </label>
          <label>
            <span className="label">Paid by</span>
            <select name="method" className="input">
              {PAYMENT_METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
        </>
      )}
      <button disabled={pending} className={paid ? "btn-ghost" : "btn-primary"}>
        {paid ? "Mark unpaid" : "Mark paid"}
      </button>
      <div className="w-full">{note(state)}</div>
    </form>
  );
}
