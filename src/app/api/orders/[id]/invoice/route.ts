import { getVendorInvoice, getViewer } from "@/lib/dal";
import { documentPdf } from "@/lib/documentPdf";

/** The vendor's invoice for a shipped order, for that vendor or that dealer. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  const order = viewer && (await getVendorInvoice(viewer, (await params).id));
  if (!order?.salesOrder?.invoiceNumber) return Response.json({ error: "Not found" }, { status: 404 });
  const { invoiceNumber, invoiceDate, dueDate, termsDays } = order.salesOrder;
  const { dealer, vendor } = order;
  const total = order.subtotalCents + (order.freightCents ?? 0);
  const dealerAddress = [dealer.address, [dealer.city, dealer.state, dealer.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const pdf = await documentPdf(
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
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Invoice-${invoiceNumber.replace(/[^A-Za-z0-9._-]/g, "_")}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
