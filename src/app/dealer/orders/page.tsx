import Link from "next/link";
import { OrderTable } from "@/components/OrderTable";
import { Portal } from "@/components/Portal";
import { listApprovedVendors, listPurchaseOrders, requireCompanyType } from "@/lib/dal";
import { orderRow } from "@/lib/orderRows";

export default async function OrdersPage() {
  const viewer = await requireCompanyType("DEALER", "purchase_orders");
  const [vendors, orders] = await Promise.all([listApprovedVendors(viewer), listPurchaseOrders(viewer)]);
  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      {vendors.length === 0 && <p className="card p-4 text-sm text-zinc-500">No vendor has approved you yet, so there&apos;s nobody to order from.</p>}
      <OrderTable
        title="Purchase orders"
        partyLabel="Vendor"
        rows={orders.map((o) => ({ ...orderRow(o), id: o.id, href: `/dealer/orders/${o.id}`, number: o.number, party: o.vendor.name }))}
      >
        {vendors.map((v) => (
          <Link key={v.id} href={`/dealer/orders/new?vendor=${v.id}`} className="btn-primary">
            + New order to {v.name}
          </Link>
        ))}
      </OrderTable>
    </Portal>
  );
}
