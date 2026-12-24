"use client";

import { deleteProduct } from "@/app/products";

export function DeleteProductButton({ id, modelNumber }: { id: string; modelNumber: string }) {
  return (
    <form
      action={deleteProduct}
      onSubmit={(e) => {
        if (!confirm(`Delete ${modelNumber}? This can't be undone.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="productId" value={id} />
      <button className="rounded-md border border-zinc-300 px-3 py-1 text-sm text-red-600">Delete</button>
    </form>
  );
}
