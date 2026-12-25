"use client";

import { useActionState } from "react";
import { receiveStock, saveWarehouse, setStock, type StockState } from "@/app/stock";

const input = "mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";
const primary = "rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50";

function Message({ state }: { state: StockState }) {
  if (state.error) return <p role="alert" className="text-sm text-red-700">{state.error}</p>;
  return state.done ? <p className="text-sm text-green-700">{state.done}</p> : null;
}

type Store = { id: string; name: string; address: string; city: string; state: string; zip: string; phone: string; fax: string; email: string };

const STORE_FIELDS = [
  ["name", "Name", "sm:col-span-2"],
  ["phone", "Phone", "sm:col-span-1"],
  ["fax", "Fax", "sm:col-span-1"],
  ["email", "Email", "sm:col-span-2"],
  ["address", "Street address", "sm:col-span-3"],
  ["city", "City", "sm:col-span-1"],
  ["state", "State", "sm:col-span-1"],
  ["zip", "ZIP", "sm:col-span-1"],
] as const;

export function WarehouseForm({ store }: { store?: Store }) {
  const [state, action, pending] = useActionState<StockState, FormData>(saveWarehouse, {});
  return (
    <form action={action} className="grid gap-2 sm:grid-cols-6">
      {store && <input type="hidden" name="id" value={store.id} />}
      {STORE_FIELDS.map(([name, label, span]) => (
        <label key={name} className={`text-sm ${span}`}>
          {label}
          <input name={name} type={name === "email" ? "email" : "text"} required={name === "name"} defaultValue={store?.[name] ?? ""} className={input} />
        </label>
      ))}
      <div className="sm:col-span-6">
        <button disabled={pending} className={primary}>
          {store ? "Save" : "Add warehouse"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}

export function StockForm({
  productId,
  warehouseId,
  available,
  onOrder,
  eta,
}: {
  productId: string;
  warehouseId: string;
  available: number;
  onOrder: number;
  eta: string;
}) {
  const [state, action, pending] = useActionState<StockState, FormData>(setStock, {});
  const [received, receive, receiving] = useActionState<StockState, FormData>(receiveStock, {});
  // Remounts the fields when the saved numbers change, so they show the new ones.
  const version = `${available}/${onOrder}/${eta}`;
  const ids = (
    <>
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="warehouseId" value={warehouseId} />
    </>
  );

  return (
    <div className="space-y-3">
      <form action={action} className="space-y-2">
        {ids}
        <input type="hidden" name="wasAvailable" value={available} />
        <input type="hidden" name="wasOnOrder" value={onOrder} />
        <input type="hidden" name="wasEta" value={eta} />
        <div key={version} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="text-sm">
            Available
            <input name="available" type="number" min={0} step={1} required defaultValue={available} className={input} />
          </label>
          <label className="text-sm">
            On order
            <input name="onOrder" type="number" min={0} step={1} required defaultValue={onOrder} className={input} />
          </label>
          <label className="text-sm">
            Estimated arrival
            <input name="eta" type="date" defaultValue={eta} className={input} />
          </label>
          <label className="text-sm">
            Note (optional)
            <input name="note" className={input} />
          </label>
        </div>
        <button disabled={pending} className={primary}>
          Save stock
        </button>
        <Message state={state} />
      </form>
      {onOrder > 0 && (
        <form action={receive} className="flex flex-wrap items-end gap-2 rounded-md bg-zinc-50 p-2">
          {ids}
          <label key={version} className="w-28 text-sm">
            Quantity
            <input name="quantity" type="number" min={1} max={onOrder} required defaultValue={onOrder} className={input} />
          </label>
          <label className="min-w-40 flex-1 text-sm">
            Note (optional)
            <input name="note" className={input} />
          </label>
          <button disabled={receiving} className={primary}>
            Receive stock
          </button>
        </form>
      )}
      <Message state={received} />
    </div>
  );
}
