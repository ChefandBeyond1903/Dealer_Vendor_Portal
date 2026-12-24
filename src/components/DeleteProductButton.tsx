"use client";

import { useActionState } from "react";
import { deleteProduct, type ProductState } from "@/app/products";

export function DeleteProductButton({ id, modelNumber }: { id: string; modelNumber: string }) {
  const [state, action] = useActionState<ProductState, FormData>(deleteProduct, {});
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Delete ${modelNumber}? This can't be undone.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="productId" value={id} />
      <button className="rounded-md border border-zinc-300 px-3 py-1 text-sm text-red-600">Delete</button>
      {state.error && <p role="alert" className="max-w-xs text-sm text-red-700">{state.error}</p>}
    </form>
  );
}
