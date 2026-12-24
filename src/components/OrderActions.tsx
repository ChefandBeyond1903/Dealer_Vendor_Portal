"use client";

import { useActionState, useState } from "react";
import { changeOrder, deleteDraft, payBill, receiveOrder, shipOrder, type OrderState } from "@/app/orders";

export function CancelOrderButton({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState<OrderState, FormData>(changeOrder, {});
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm("Cancel this order? The stock goes back to the warehouse.")) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="intent" value="cancel" />
      <button disabled={pending} className="rounded-md border border-zinc-300 px-4 py-2 text-sm text-red-600">
        Cancel order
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

const field = "mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";

export function ShipForm({ orderId, needsFreight }: { orderId: string; needsFreight: boolean }) {
  const [state, action, pending] = useActionState<OrderState, FormData>(shipOrder, {});
  const [carrier, setCarrier] = useState("");
  const [tracking, setTracking] = useState("");
  const [freight, setFreight] = useState("");
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm("Ship this order and bill the dealer? It can't be cancelled after that.")) e.preventDefault();
      }}
      className="flex flex-wrap items-end gap-2 rounded-md bg-zinc-50 p-3 text-sm"
    >
      <input type="hidden" name="orderId" value={orderId} />
      <label className="min-w-40 flex-1">
        Carrier
        <input name="carrier" required value={carrier} onChange={(e) => setCarrier(e.target.value)} className={field} />
      </label>
      <label className="min-w-48 flex-1">
        Tracking number
        <input name="trackingNumber" required value={tracking} onChange={(e) => setTracking(e.target.value)} className={field} />
      </label>
      {needsFreight && (
        <label className="w-40">
          Freight ($, 0 if free)
          <input name="freight" required inputMode="decimal" value={freight} onChange={(e) => setFreight(e.target.value)} className={field} />
        </label>
      )}
      <button disabled={pending} className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-50">
        Save and Ship
      </button>
      {state.error && <p role="alert" className="w-full text-red-700">{state.error}</p>}
    </form>
  );
}

export function ReceiveButton({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState<OrderState, FormData>(receiveOrder, {});
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm("Add all items on this order to your inventory?")) e.preventDefault();
      }}
    >
      <input type="hidden" name="orderId" value={orderId} />
      <button disabled={pending} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
        Receive into my inventory
      </button>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    </form>
  );
}

export function PayBillButton({ billId }: { billId: string }) {
  return (
    <form
      action={payBill}
      onSubmit={(e) => {
        if (!confirm("Mark this bill as paid?")) e.preventDefault();
      }}
    >
      <input type="hidden" name="billId" value={billId} />
      <button className="rounded-md border border-zinc-300 px-3 py-1 text-sm">Mark paid</button>
    </form>
  );
}
