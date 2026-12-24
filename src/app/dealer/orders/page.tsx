import Link from "next/link";
import { STATUS_LABEL } from "@/components/OrderDetails";
import { Portal } from "@/components/Portal";
import { listApprovedVendors, listPurchaseOrders, requireCompanyType } from "@/lib/dal";
import { formatMoney } from "@/lib/money";

const card = "rounded-lg border border-zinc-200 bg-white p-4";

export default async function OrdersPage() {
  const viewer = await requireCompanyType("DEALER");
  const [vendors, orders] = await Promise.all([listApprovedVendors(viewer), listPurchaseOrders(viewer)]);
  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <section className={card}>
        <h2 className="mb-2 font-semibold">New purchase order</h2>
        {vendors.length === 0 && <p className="text-sm text-zinc-500">No vendor has approved you yet.</p>}
        <p className="flex flex-wrap gap-2">
          {vendors.map((v) => (
            <Link key={v.id} href={`/dealer/orders/new?vendor=${v.id}`} className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white">
              Order from {v.name}
            </Link>
          ))}
        </p>
      </section>
      <section className={card}>
        <h2 className="mb-2 font-semibold">Your orders</h2>
        {orders.length === 0 && <p className="text-sm text-zinc-500">No orders yet.</p>}
        <ul className="divide-y divide-zinc-100 text-sm">
          {orders.map((o) => (
            <li key={o.id} className="py-2">
              <Link href={`/dealer/orders/${o.id}`} className="flex flex-wrap gap-x-3">
                <span className="font-medium text-indigo-600 underline">PO {o.number}</span>
                <span>{o.vendor.name}</span>
                <span className="text-zinc-500">{STATUS_LABEL[o.status]}</span>
                <span className="ml-auto">{formatMoney(o.subtotalCents + (o.freightCents ?? 0))}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </Portal>
  );
}
