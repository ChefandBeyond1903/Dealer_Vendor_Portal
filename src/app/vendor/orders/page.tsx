import { OrderTable } from "@/components/OrderTable";
import { Portal } from "@/components/Portal";
import { listSalesOrders, requireCompanyType } from "@/lib/dal";
import { orderRow } from "@/lib/orderRows";

export default async function SalesOrdersPage() {
  const viewer = await requireCompanyType("VENDOR", "sales_orders");
  const orders = await listSalesOrders(viewer);
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <OrderTable
        title="Sales orders"
        partyLabel="Dealer"
        rows={orders.map(({ id, number, purchaseOrder: po }) => ({
          ...orderRow(po),
          search: `${orderRow(po).search} ${po.warehouse.name}`,
          id,
          href: `/vendor/orders/${id}`,
          number,
          party: po.dealer.name,
          theirNumber: po.number,
        }))}
      />
    </Portal>
  );
}
