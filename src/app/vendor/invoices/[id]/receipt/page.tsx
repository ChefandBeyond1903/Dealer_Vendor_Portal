import { notFound } from "next/navigation";
import { Receipt } from "@/components/Receipt";
import { getVendorInvoice, requireCompanyType } from "@/lib/dal";
import { storeDetails } from "@/lib/store";

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireCompanyType("VENDOR", "invoices");
  const order = await getVendorInvoice(viewer, (await params).id);
  const sale = order?.salesOrder;
  if (!order || !sale?.invoiceNumber) notFound();
  const v = storeDetails(order.vendor, order.warehouse);
  const freight = order.freightCents ?? 0;
  return (
    <Receipt
      seller={[v.name, v.address, [v.city, v.state, v.zip].filter(Boolean).join(" "), v.phone, v.email]}
      title={`Invoice ${sale.invoiceNumber}`}
      date={day.format(new Date(sale.invoiceDate))}
      customer={order.dealer.name}
      lines={order.lines.map((l) => ({ ...l, unitPriceCents: l.unitCostCents, netCents: l.quantity * l.unitCostCents }))}
      totals={[["Subtotal", order.subtotalCents], ["Shipping", freight], ["TOTAL", order.subtotalCents + freight]]}
      back={`/vendor/invoices/${order.id}`}
      pdf={`/api/orders/${order.id}/invoice`}
    />
  );
}
