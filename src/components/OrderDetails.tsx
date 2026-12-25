import type { OrderStatus } from "@prisma/client";
import { Badge } from "@/components/Badge";
import { formatMoney } from "@/lib/money";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  DRAFT: "Draft",
  SENT: "Waiting to ship",
  SHIPPED: "Shipped",
  CANCELLED: "Cancelled",
};

const TONE = { DRAFT: "zinc", SENT: "amber", SHIPPED: "green", CANCELLED: "red" } as const;

const when = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" });

type Order = {
  id: string;
  status: OrderStatus;
  note: string;
  shipTo: string;
  shipVia: string;
  createdBy?: string;
  /** Only in the dealer's own view. */
  memo?: string;
  subtotalCents: number;
  freightCents: number | null;
  sentAt: Date | null;
  shippedAt: Date | null;
  cancelledAt: Date | null;
  cancelledBy: string | null;
  warehouse: { name: string };
  vendor: { name: string };
  dealer: { name: string };
  carrier: string | null;
  trackingNumber: string | null;
  receivedAt: Date | null;
  salesOrder?: { invoiceNumber: string | null } | null;
  lines: { id: string; modelNumber: string; description: string; quantity: number; unitCostCents: number; customerProject?: string }[];
};

const box = (title: string, children: React.ReactNode) => (
  <div className="overflow-hidden rounded-md border border-zinc-200">
    <p className="bg-zinc-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500">{title}</p>
    <div className="whitespace-pre-line break-words px-3 py-2">{children}</div>
  </div>
);

/** A sent order, set out like the printed one. */
export function OrderDetails({ order: o }: { order: Order }) {
  const projects = o.lines.some((l) => l.customerProject);
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-start gap-2">
        <p>
          <Badge tone={TONE[o.status]}>{STATUS_LABEL[o.status]}</Badge>
          <span className="ml-2 text-zinc-500">
            Ships from {o.warehouse.name}
            {o.shipVia && ` via ${o.shipVia}`}
            {o.createdBy && ` · Created by ${o.createdBy}`}
          </span>
        </p>
        <a href={`/api/orders/${o.id}/pdf`} target="_blank" className="btn-secondary ml-auto">
          Print / PDF
        </a>
      </div>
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
      {o.salesOrder?.invoiceNumber && (
        <p>
          Invoice {o.salesOrder.invoiceNumber} ·{" "}
          <a href={`/api/orders/${o.id}/invoice`} className="text-indigo-600 underline">
            Download invoice
          </a>
        </p>
      )}
      {o.receivedAt && <p className="text-green-700">Received into dealer inventory {when.format(o.receivedAt)}</p>}

      <div className="grid gap-3 sm:grid-cols-2">
        {box("Vendor", o.vendor.name)}
        {box("Ship to", o.shipTo || o.dealer.name)}
      </div>

      <div className="overflow-x-auto rounded-md border border-zinc-200">
        <table className="w-full">
          <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-3 py-2">Model #</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2 text-right">Qty</th>
              <th className="px-3 py-2 text-right">Rate</th>
              <th className="px-3 py-2 text-right">Amount</th>
              {projects && <th className="px-3 py-2">Customer/Project</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {o.lines.map((l) => (
              <tr key={l.id} className="align-top">
                <td className="px-3 py-2 font-semibold">{l.modelNumber}</td>
                <td className="px-3 py-2">{l.description}</td>
                <td className="px-3 py-2 text-right">{l.quantity}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">{formatMoney(l.unitCostCents)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right font-medium">{formatMoney(l.quantity * l.unitCostCents)}</td>
                {projects && <td className="px-3 py-2">{l.customerProject}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {o.note && <p className="whitespace-pre-line break-words">Message to vendor: {o.note}</p>}
      {o.memo && <p className="whitespace-pre-line break-words text-zinc-500">Memo (only you see this): {o.memo}</p>}

      <div className="ml-auto max-w-xs space-y-1 border-t border-zinc-200 pt-2 text-right">
        <p>Subtotal {formatMoney(o.subtotalCents)}</p>
        <p>Shipping {o.freightCents === null ? "to be confirmed" : o.freightCents === 0 ? "free" : formatMoney(o.freightCents)}</p>
        <p className="font-semibold">Total {formatMoney(o.subtotalCents + (o.freightCents ?? 0))}</p>
      </div>
    </div>
  );
}
