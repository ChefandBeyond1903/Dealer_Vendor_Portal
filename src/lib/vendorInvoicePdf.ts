import "server-only";
import type { getVendorInvoice } from "@/lib/dal";
import { documentPdf } from "@/lib/documentPdf";
import { storeDetails } from "@/lib/store";

/** A shipped order printed as the vendor's invoice. */
export function vendorInvoicePdf(order: NonNullable<Awaited<ReturnType<typeof getVendorInvoice>>>) {
  if (!order.salesOrder) throw new Error("No invoice");
  const { invoiceNumber, invoiceDate, dueDate, termsDays } = order.salesOrder;
  const { dealer } = order;
  const vendor = storeDetails(order.vendor, order.warehouse);
  const total = order.subtotalCents + (order.freightCents ?? 0);
  const dealerAddress = [dealer.address, [dealer.city, dealer.state, dealer.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return documentPdf(
    {
      kind: "INVOICE",
      number: order.salesOrder.number,
      label: `Invoice ${invoiceNumber}`,
      createdAt: order.shippedAt ?? order.createdAt,
      invoiceDate,
      dueDate,
      termsDays,
      customerName: dealer.name,
      customerCompany: "",
      customerEmail: dealer.email,
      customerPhone: dealer.phone,
      customerAddress: dealerAddress,
      shipAddress: order.shipTo,
      note: `Your PO ${order.number} · ${order.carrier} tracking ${order.trackingNumber}`,
      subtotalCents: order.subtotalCents,
      discountCents: 0,
      taxBps: 0,
      taxCents: 0,
      shippingCents: order.freightCents ?? 0,
      ccFeeBps: 0,
      ccFeeCents: 0,
      totalCents: total,
      amountPaidCents: 0,
      lines: order.lines.map((l) => ({ ...l, unitPriceCents: l.unitCostCents, discountCents: 0 })),
    },
    vendor,
    vendor.logo,
  );
}
