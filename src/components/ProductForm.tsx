"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveProduct, type ProductState } from "@/app/products";
import { MAX_SPEC_SHEET_BYTES } from "@/lib/productInput";

const input = "mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";

export function ProductForm({
  id,
  initial = {},
  active = true,
  specSheet,
}: {
  id?: string;
  initial?: Record<string, string>;
  active?: boolean;
  specSheet?: string;
}) {
  const [state, action, pending] = useActionState<ProductState, FormData>(saveProduct, {});
  // After an error, show what was typed rather than the saved values.
  const v = state.values ?? initial;
  const isActive = state.values ? state.values.active === "on" : active;

  const field = (name: string, label: string, required = false, decimal = true) => (
    <label className="block text-sm">
      {label}
      <input name={name} required={required} defaultValue={v[name]} inputMode={decimal ? "decimal" : "text"} className={input} />
    </label>
  );

  return (
    <form action={action} className="space-y-3">
      {state.error && (
        <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error} {specSheet === undefined && "Choose the spec sheet again if you had one."}
        </p>
      )}
      {id && <input type="hidden" name="id" value={id} />}
      <div className="grid gap-3 sm:grid-cols-3">
        {field("modelNumber", "Model number", true, false)}
        {field("sku", "SKU #", false, false)}
        {field("category", "Category", false, false)}
      </div>
      <label className="block text-sm">
        Description
        <textarea name="description" required rows={3} defaultValue={v.description} className={input} />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        {field("listPriceCents", "List price ($)", true)}
        {field("mapPriceCents", "MAP price ($)")}
        {field("umrpCents", "UMRP ($)")}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {field("weightLb", "Weight (lb)")}
        {field("widthIn", "Width (in)")}
        {field("depthIn", "Depth (in)")}
        {field("heightIn", "Height (in)")}
      </div>
      <label className="block text-sm">
        Spec sheet (PDF, up to 10 MB)
        <input
          type="file"
          name="specSheet"
          accept="application/pdf,.pdf"
          className={input}
          onChange={(e) => {
            const tooBig = (e.target.files?.[0]?.size ?? 0) > MAX_SPEC_SHEET_BYTES;
            e.target.setCustomValidity(tooBig ? "The spec sheet must be 10 MB or smaller." : "");
            e.target.reportValidity();
          }}
        />
      </label>
      {id && specSheet && (
        <p className="text-sm">
          Current:{" "}
          <a href={`/api/products/${id}/specsheet`} target="_blank" className="break-all text-indigo-600 underline">
            {specSheet}
          </a>
          <label className="ml-3 whitespace-nowrap">
            <input type="checkbox" name="removeSpecSheet" /> Remove it
          </label>
        </p>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={isActive} />
        Active (approved dealers can see it)
      </label>
      <div className="flex gap-2">
        <button disabled={pending} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          {pending ? "Saving…" : "Save product"}
        </button>
        <Link href="/vendor/products" className="rounded-md border border-zinc-300 px-4 py-2 text-sm">
          Cancel
        </Link>
      </div>
    </form>
  );
}
