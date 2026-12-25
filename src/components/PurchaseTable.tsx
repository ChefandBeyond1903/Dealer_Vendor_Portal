import Link from "next/link";
import { Badge } from "@/components/Badge";
import { formatMoney } from "@/lib/money";

/* A vendor's purchase orders, and the bills for those received. */

type Row = {
  id: string;
  number: number;
  supplier: string;
  status: "OPEN" | "RECEIVED" | "CANCELLED";
  expectedDate: string;
  billNumber: string;
  dueDate: string;
  paidOn: string;
  shippingCents: number;
  createdAt: Date;
  warehouse: { name: string };
  lines: { quantity: number; unitCostCents: number }[];
};

export const purchaseTotal = (p: { shippingCents: number; lines: { quantity: number; unitCostCents: number }[] }) =>
  p.lines.reduce((sum, l) => sum + l.quantity * l.unitCostCents, p.shippingCents);

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
export const showDay = (value: string | Date) => (value ? day.format(new Date(value)) : "—");
const TONE = { OPEN: "amber", RECEIVED: "green", CANCELLED: "red" } as const;

/** Narrows a list to one warehouse; staff tied to one don't get the choice. */
export function WarehouseFilter({ warehouses, value }: { warehouses: { id: string; name: string }[]; value: string }) {
  if (warehouses.length < 2) return null;
  return (
    <form className="flex items-center gap-2 text-sm">
      <select name="warehouse" defaultValue={value} className="input w-56" aria-label="Warehouse">
        <option value="">All warehouses</option>
        {warehouses.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
      <button className="btn-secondary">Show</button>
    </form>
  );
}

export function PurchaseTable({ rows, bills, today }: { rows: Row[]; bills?: boolean; today: string }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            {[bills ? "Supplier invoice" : "PO #", "Supplier", "Warehouse", bills ? "Due" : "Expected", "Total", "Status"].map((h) => (
              <th key={h} className="px-4 py-2.5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {rows.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-6 text-center text-zinc-500">
                {bills ? "No bills yet. Receiving a purchase order makes one." : "No purchase orders yet."}
              </td>
            </tr>
          )}
          {rows.map((p) => (
            <tr key={p.id}>
              <td className="px-4 py-2.5">
                <Link href={`/vendor/purchasing/${p.id}`} className="font-medium text-indigo-600 underline">
                  {bills ? p.billNumber || `PO ${p.number}` : p.number}
                </Link>
              </td>
              <td className="px-4 py-2.5">{p.supplier}</td>
              <td className="px-4 py-2.5">{p.warehouse.name}</td>
              <td className="px-4 py-2.5">{showDay(bills ? p.dueDate : p.expectedDate)}</td>
              <td className="px-4 py-2.5">{formatMoney(purchaseTotal(p))}</td>
              <td className="px-4 py-2.5">
                {bills ? (
                  p.paidOn ? (
                    <Badge tone="green">Paid {showDay(p.paidOn)}</Badge>
                  ) : (
                    <Badge tone={p.dueDate && p.dueDate < today ? "red" : "amber"}>{p.dueDate && p.dueDate < today ? "Overdue" : "Open"}</Badge>
                  )
                ) : (
                  <Badge tone={TONE[p.status]}>{p.status[0] + p.status.slice(1).toLowerCase()}</Badge>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
