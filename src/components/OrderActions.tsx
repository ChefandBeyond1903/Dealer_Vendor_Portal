"use client";

import { useActionState } from "react";
import { changeOrder, deleteDraft, type OrderState } from "@/app/orders";

export function OrderAction({ orderId, intent }: { orderId: string; intent: "ship" | "cancel" }) {
  const [state, action, pending] = useActionState<OrderState, FormData>(changeOrder, {});
  const ship = intent === "ship";
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(ship ? "Mark this order as shipped? It can't be cancelled after that." : "Cancel this order? The stock goes back to the warehouse.")) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="intent" value={intent} />
      <button
        disabled={pending}
        className={ship ? "rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white" : "rounded-md border border-zinc-300 px-4 py-2 text-sm text-red-600"}
      >
        {ship ? "Mark shipped" : "Cancel order"}
      </button>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    </form>
  );
}

export function DeleteDraftButton({ orderId }: { orderId: string }) {
  return (
    <form
      action={deleteDraft}
      onSubmit={(e) => {
        if (!confirm("Delete this draft?")) e.preventDefault();
      }}
    >
      <input type="hidden" name="orderId" value={orderId} />
      <button className="text-sm text-red-600 underline">Delete draft</button>
    </form>
  );
}
