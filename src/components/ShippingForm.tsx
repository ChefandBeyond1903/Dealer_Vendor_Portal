"use client";

import { useActionState } from "react";
import { saveShipping, type ShippingState } from "@/app/shipping";

const input = "mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";

export function ShippingForm({ initial, rows }: { initial: Record<string, string>; rows: number }) {
  const [state, action, pending] = useActionState<ShippingState, FormData>(saveShipping, {});
  const v = state.values ?? initial;
  return (
    <form action={action} className="space-y-4 text-sm">
      <fieldset className="space-y-1">
        <legend className="mb-1 font-medium">Base shipping on</legend>
        {[
          ["QUANTITY", "Order quantity (number of units)"],
          ["AMOUNT", "Order amount (dollars, at the dealer's cost)"],
        ].map(([value, label]) => (
          <label key={value} className="flex items-center gap-2">
            <input type="radio" name="basis" value={value} defaultChecked={(v.basis ?? "AMOUNT") === value} />
            {label}
          </label>
        ))}
      </fieldset>
      <label className="block max-w-xs">
        Free freight from (units or $, blank for never)
        <input name="freeFrom" inputMode="decimal" defaultValue={v.freeFrom} className={input} />
      </label>
      <div className="max-w-md space-y-2">
        <p className="font-medium">Flat shipping charge per order</p>
        <p className="text-zinc-500">The first rate starts at 0. Leave unused rows blank.</p>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="grid grid-cols-2 gap-2">
            <label>
              From (units or $)
              <input name={`from${i}`} inputMode="decimal" defaultValue={v[`from${i}`]} className={input} />
            </label>
            <label>
              Shipping ($)
              <input name={`cost${i}`} inputMode="decimal" defaultValue={v[`cost${i}`]} className={input} />
            </label>
          </div>
        ))}
      </div>
      {state.error && <p role="alert" className="text-red-700">{state.error}</p>}
      {state.done && <p className="text-green-700">{state.done}</p>}
      <button disabled={pending} className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-50">
        Save shipping
      </button>
    </form>
  );
}
