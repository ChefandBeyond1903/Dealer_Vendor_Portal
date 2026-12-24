"use client";

import { useActionState } from "react";
import { addProduct, type ProductState } from "@/app/connections";

const input = "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";

export function AddProductForm() {
  const [state, action, pending] = useActionState<ProductState, FormData>(addProduct, {});
  return (
    <form action={action} className="mb-3 flex flex-wrap gap-2">
      <input name="sku" required placeholder="SKU" aria-label="SKU" className={input} />
      <input name="name" required placeholder="Product name" aria-label="Product name" className={`${input} min-w-48 flex-1`} />
      <input name="description" placeholder="Description (optional)" aria-label="Description" className={`${input} min-w-48 flex-1`} />
      <input name="price" required inputMode="decimal" placeholder="Price" aria-label="Price" className={`${input} w-28`} />
      <button disabled={pending} className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
        Add product
      </button>
      {state.error && (
        <p role="alert" className="w-full text-sm text-red-700">
          {state.error}
        </p>
      )}
    </form>
  );
}
