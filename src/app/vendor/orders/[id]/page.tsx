import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderAction } from "@/components/OrderActions";
import { OrderDetails } from "@/components/OrderDetails";
import { Portal } from "@/components/Portal";
import { getSalesOrder, requireCompanyType } from "@/lib/dal";

export default async function SalesOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireCompanyType("VENDOR");
  const order = await getSalesOrder(viewer, (await params).id);
  if (!order) notFound();
  const po = order.purchaseOrder;
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <Link href="/vendor/orders" className="text-sm text-indigo-600 underline">
        ← All orders
      </Link>
      <section className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="font-semibold">
          SO {order.number} from {po.dealer.name} <span className="font-normal text-zinc-500">(their PO {po.number})</span>
        </h2>
        <OrderDetails order={po} />
        {po.status === "SENT" && (
          <div className="flex flex-wrap gap-2">
            <OrderAction orderId={po.id} intent="ship" />
            <OrderAction orderId={po.id} intent="cancel" />
          </div>
        )}
      </section>
    </Portal>
  );
}
