import Link from "next/link";
import { STATUS_LABEL } from "@/components/OrderDetails";
import { Portal } from "@/components/Portal";
import { listSalesOrders, requireCompanyType } from "@/lib/dal";
import { formatMoney } from "@/lib/money";

export default async function SalesOrdersPage() {
  const viewer = await requireCompanyType("VENDOR");
  const orders = await listSalesOrders(viewer);
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <Link href="/vendor" className="text-sm text-indigo-600 underline">
        ← Back to products
      </Link>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-2 font-semibold">Sales orders</h2>
        {orders.length === 0 && <p className="text-sm text-zinc-500">No orders yet.</p>}
        <ul className="divide-y divide-zinc-100 text-sm">
          {orders.map(({ id, number, purchaseOrder: po }) => (
            <li key={id} className="py-2">
              <Link href={`/vendor/orders/${id}`} className="flex flex-wrap gap-x-3">
                <span className="font-medium text-indigo-600 underline">SO {number}</span>
                <span>{po.dealer.name}</span>
                <span className="text-zinc-500">{STATUS_LABEL[po.status]}</span>
                <span className="ml-auto">{formatMoney(po.subtotalCents + (po.freightCents ?? 0))}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </Portal>
  );
}
