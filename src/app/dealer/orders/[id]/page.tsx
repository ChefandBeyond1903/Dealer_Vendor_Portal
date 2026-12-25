import Link from "next/link";
import { notFound } from "next/navigation";
import { CancelOrderButton, DeleteDraftButton, ReceiveButton } from "@/components/OrderActions";
import { OrderBuilder } from "@/components/OrderBuilder";
import { OrderDetails } from "@/components/OrderDetails";
import { Portal } from "@/components/Portal";
import { getOrderForm, getPurchaseOrder, requireCompanyType } from "@/lib/dal";
import { orderBuyer } from "@/lib/orderBuyer";

const DONE: Record<string, string> = {
  saved: "Draft saved. It hasn't been sent.",
  sent: "Order sent to the vendor.",
  already: "This order had already been sent.",
};

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const viewer = await requireCompanyType("DEALER", "purchase_orders");
  const order = await getPurchaseOrder(viewer, (await params).id);
  if (!order) notFound();
  const done = DONE[(await searchParams).done ?? ""];
  // A draft is edited against live stock, if the vendor still has us approved.
  const form = order.status === "DRAFT" ? await getOrderForm(viewer, order.vendorId) : null;

  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <Link href="/dealer/orders" className="text-sm text-indigo-600 underline">
        ← All orders
      </Link>
      <section className={form ? "space-y-3" : "card space-y-3 p-4"}>
        <h2 className="text-xl font-semibold">
          PO {order.number} to {order.vendor.name}
        </h2>
        {done && <p className="rounded bg-green-50 px-3 py-2 text-sm text-green-800">{done}</p>}
        {form ? (
          <OrderBuilder
            id={order.id}
            {...form}
            number={order.number}
            buyer={await orderBuyer(viewer)}
            initial={{
              warehouseId: order.warehouseId,
              note: order.note,
              shipTo: order.shipTo,
              shipVia: order.shipVia,
              memo: order.memo,
              lines: order.lines.map((l) => ({ productId: l.productId ?? "", quantity: l.quantity, project: l.customerProject })),
            }}
          />
        ) : (
          <OrderDetails order={order} />
        )}
        {order.status === "DRAFT" && <DeleteDraftButton orderId={order.id} />}
        {order.status === "SENT" && <CancelOrderButton orderId={order.id} />}
        {order.status === "SHIPPED" && !order.receivedAt && <ReceiveButton orderId={order.id} />}
      </section>
    </Portal>
  );
}
