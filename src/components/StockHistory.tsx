import type { StockChange } from "@prisma/client";

const when = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" });
const LABEL = {
  UPDATE: "Updated", RECEIVE: "Received", PRODUCT_DELETED: "Product deleted",
  ORDER: "Ordered",
  ORDER_CANCELLED: "Order cancelled", SUPPLIER_ORDER: "Purchase order", SUPPLIER_CANCELLED: "Purchase cancelled",
} as const;

export function StockHistory({ changes }: { changes: StockChange[] }) {
  if (!changes.length) return <p className="text-sm text-zinc-500">No stock changes yet.</p>;
  return (
    <ul className="divide-y divide-zinc-100 text-sm">
      {changes.map((c) => {
        const parts = [
          c.availableBefore !== c.availableAfter && `Available ${c.availableBefore} → ${c.availableAfter}`,
          c.onOrderBefore !== c.onOrderAfter && `On order ${c.onOrderBefore} → ${c.onOrderAfter}`,
          c.etaBefore !== c.etaAfter && `Arrival ${c.etaBefore ?? "none"} → ${c.etaAfter ?? "none"}`,
        ].filter(Boolean);
        return (
          <li key={c.id} className="break-words py-2">
            <p>
              <span className="font-medium">{LABEL[c.type]}</span> · {c.modelNumber} · {c.warehouseName}
            </p>
            <p>{parts.join(" · ")}</p>
            <p className="text-zinc-500">
              {when.format(c.createdAt)} · {c.userName}
              {c.note && ` · ${c.note}`}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
