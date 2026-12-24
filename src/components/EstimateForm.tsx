"use client";

import { useActionState, useState } from "react";
import { estimateOrder, type EstimateState } from "@/app/shipping";
import { formatMoney } from "@/lib/money";
import { formatLevel } from "@/lib/shipping";

/** Controlled, so the numbers stay put after an estimate. */
export function QuantityInput({ id, label }: { id: string; label: string }) {
  const [value, setValue] = useState("");
  return (
    <label className="w-20 text-xs text-zinc-500">
      Quantity
      <input
        name={`qty_${id}`}
        aria-label={`Quantity of ${label}`}
        type="number"
        min={0}
        step={1}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900"
      />
    </label>
  );
}

export function EstimateForm({ vendorId, rule, children }: { vendorId: string; rule: string[]; children: React.ReactNode }) {
  const [state, action, pending] = useActionState<EstimateState, FormData>(estimateOrder, {});
  const e = state.estimate;
  return (
    <form action={action}>
      <input type="hidden" name="vendorId" value={vendorId} />
      <ul className="mb-2 rounded-md bg-zinc-50 px-3 py-2 text-sm">
        {rule.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {children}
      {/* Stays at the bottom of the screen while the list scrolls. */}
      <div className="sticky bottom-0 space-y-1 border-t border-zinc-200 bg-white py-3 text-sm" aria-live="polite">
        {state.error && <p className="text-red-700">{state.error}</p>}
        {e && (
          <div data-estimate={JSON.stringify(e)}>
            <p>
              {formatLevel("QUANTITY", e.quantity)} · Your cost {formatMoney(e.subtotalCents)}
            </p>
            <p className="font-medium">
              Estimated shipping:{" "}
              {e.shippingCents === null ? "ask the vendor" : e.shippingCents === 0 ? "Free" : formatMoney(e.shippingCents)}
            </p>
            {e.shippingCents !== null && <p>Estimated total: {formatMoney(e.subtotalCents + e.shippingCents)}</p>}
            {e.basis && e.remaining !== null && (
              <p className={e.remaining ? "text-amber-700" : "text-green-700"}>
                {e.remaining
                  ? `Add ${formatLevel(e.basis, e.remaining)} more to get free freight.`
                  : "You've reached free freight."}
              </p>
            )}
          </div>
        )}
        <button disabled={pending} className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-50">
          {pending ? "Calculating…" : "Estimate shipping"}
        </button>
      </div>
    </form>
  );
}
