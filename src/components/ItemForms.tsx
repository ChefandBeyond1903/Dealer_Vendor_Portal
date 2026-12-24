"use client";

import Link from "next/link";
import { useActionState } from "react";
import { deleteItem, saveItem, saveSellingPrice, type ItemState } from "@/app/inventory";

const input = "mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";

export function ItemForm({ id, initial = {} }: { id?: string; initial?: Record<string, string> }) {
  const [state, action, pending] = useActionState<ItemState, FormData>(saveItem, {});
  const v = state.values ?? initial;
  const field = (name: string, label: string, required = false, mode: "text" | "decimal" | "numeric" = "text") => (
    <label className="block text-sm">
      {label}
      <input name={name} required={required} defaultValue={v[name]} inputMode={mode} className={input} />
    </label>
  );
  return (
    <form action={action} className="space-y-3">
      {state.error && (
        <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      {id && <input type="hidden" name="id" value={id} />}
      <div className="grid gap-3 sm:grid-cols-3">
        {field("modelNumber", "Model number", true)}
        {field("sku", "SKU #")}
        {field("category", "Category")}
      </div>
      {field("description", "Description", true)}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {field("quantity", "Quantity on hand", true, "numeric")}
        {field("costCents", "Cost ($)", false, "decimal")}
        {field("priceCents", "Selling price ($)", false, "decimal")}
        {field("location", "Location")}
      </div>
      <div className="flex gap-2">
        <button disabled={pending} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          {pending ? "Saving…" : "Save"}
        </button>
        <Link href="/dealer/catalog" className="rounded-md border border-zinc-300 px-4 py-2 text-sm">
          Cancel
        </Link>
      </div>
    </form>
  );
}

export function DeleteItemButton({ id, modelNumber }: { id: string; modelNumber: string }) {
  return (
    <form
      action={deleteItem}
      onSubmit={(e) => {
        if (!confirm(`Delete ${modelNumber} from your inventory?`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="itemId" value={id} />
      <button className="rounded-md border border-zinc-300 px-3 py-1 text-sm text-red-600">Delete</button>
    </form>
  );
}

/** The one field a dealer can change on a vendor's product. */
export function SellingPriceForm({ productId, initial }: { productId: string; initial: string }) {
  const [state, action, pending] = useActionState<ItemState, FormData>(saveSellingPrice, {});
  const v = state.values?.priceCents ?? initial;
  return (
    <form action={action} className="space-y-3">
      {state.error && (
        <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      <input type="hidden" name="productId" value={productId} />
      <label className="block max-w-xs text-sm">
        Your selling price ($)
        <input name="priceCents" defaultValue={v} inputMode="decimal" placeholder="Leave blank to use list price" className={input} />
      </label>
      <div className="flex gap-2">
        <button disabled={pending} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          {pending ? "Saving…" : "Save"}
        </button>
        <Link href="/dealer/catalog" className="rounded-md border border-zinc-300 px-4 py-2 text-sm">
          Cancel
        </Link>
      </div>
    </form>
  );
}
