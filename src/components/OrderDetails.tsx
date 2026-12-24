import type { OrderStatus } from "@prisma/client";
import { formatMoney } from "@/lib/money";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  DRAFT: "Draft",
  SENT: "Waiting to ship",
  SHIPPED: "Shipped",
  CANCELLED: "Cancelled",
};

const when = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" });

type Order = {
  status: OrderStatus;
  note: string;
  subtotalCents: number;
  freightCents: number | null;
  sentAt: Date | null;
  shippedAt: Date | null;
  cancelledAt: Date | null;
  cancelledBy: string | null;
  warehouse: { name: string };
  carrier: string | null;
  trackingNumber: string | null;
  receivedAt: Date | null;
  lines: { id: string; modelNumber: string; description: string; quantity: number; unitCostCents: number }[];
};

export function OrderDetails({ order: o }: { order: Order }) {
  return (
    <div className="space-y-2 text-sm">
      <p>
        <span className="font-medium">{STATUS_LABEL[o.status]}</span> · Ships from {o.warehouse.name}
      </p>
      <p className="text-zinc-500">
        {o.sentAt && `Sent ${when.format(o.sentAt)}`}
        {o.shippedAt && ` · Shipped ${when.format(o.shippedAt)}`}
        {o.cancelledAt && ` · Cancelled by ${o.cancelledBy} ${when.format(o.cancelledAt)}`}
      </p>
      {o.trackingNumber && (
        <p className="break-words">
          {o.carrier} · Tracking {o.trackingNumber}
        </p>
      )}
      {o.receivedAt && <p className="text-green-700">Received into dealer inventory {when.format(o.receivedAt)}</p>}
      <ul className="divide-y divide-zinc-100">
        {o.lines.map((l) => (
          <li key={l.id} className="flex flex-wrap gap-2 py-2">
            <div className="min-w-0 flex-1 basis-56 break-words">
              <p className="font-medium">{l.modelNumber}</p>
              <p>{l.description}</p>
            </div>
            <span>
              {l.quantity} × {formatMoney(l.unitCostCents)} = {formatMoney(l.quantity * l.unitCostCents)}
            </span>
          </li>
        ))}
      </ul>
      {o.note && <p className="break-words">Note: {o.note}</p>}
      <div className="border-t border-zinc-200 pt-2">
        <p>Subtotal {formatMoney(o.subtotalCents)}</p>
        <p>Freight {o.freightCents === null ? "to be confirmed" : o.freightCents === 0 ? "free" : formatMoney(o.freightCents)}</p>
        <p className="font-semibold">Total {formatMoney(o.subtotalCents + (o.freightCents ?? 0))}</p>
      </div>
    </div>
  );
}
