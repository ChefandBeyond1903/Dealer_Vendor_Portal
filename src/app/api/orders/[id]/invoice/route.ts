import { can } from "@/lib/permissions";
import { getVendorInvoice, getViewer } from "@/lib/dal";
import { vendorInvoicePdf } from "@/lib/vendorInvoicePdf";

/** The vendor's invoice for a shipped order, for that vendor or that dealer. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  const allowed = viewer && (viewer.company.type === "VENDOR" ? can(viewer, "invoices") : can(viewer, "bills", "purchase_orders"));
  const order = allowed ? await getVendorInvoice(viewer, (await params).id) : null;
  if (!order?.salesOrder?.invoiceNumber) return Response.json({ error: "Not found" }, { status: 404 });
  const { invoiceNumber } = order.salesOrder;
  const pdf = await vendorInvoicePdf(order);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Invoice-${invoiceNumber.replace(/[^A-Za-z0-9._-]/g, "_")}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
