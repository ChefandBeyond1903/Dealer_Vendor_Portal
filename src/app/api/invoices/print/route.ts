import { can } from "@/lib/permissions";
import { PDFDocument } from "pdf-lib";
import { getDocument, getInvoiceSettings, getOwnLogo, getVendorInvoice, getViewer } from "@/lib/dal";
import { documentPdf } from "@/lib/documentPdf";
import { vendorInvoicePdf } from "@/lib/vendorInvoicePdf";

/** "Print selected": the chosen invoices as one PDF. Ids that aren't yours are skipped. */
export async function GET(request: Request) {
  const viewer = await getViewer();
  if (!viewer || viewer.company.status !== "APPROVED") return Response.json({ error: "Not signed in" }, { status: 401 });
  if (!can(viewer, "invoices")) return Response.json({ error: "Not found" }, { status: 404 });
  const ids = [...new Set((new URL(request.url).searchParams.get("ids") ?? "").split(",").filter(Boolean))].slice(0, 100);
  const all = await PDFDocument.create();
  for (const id of ids) {
    let bytes: Uint8Array | null = null;
    if (viewer.company.type === "DEALER") {
      const doc = await getDocument(viewer, id);
      if (doc) bytes = await documentPdf(doc, await getInvoiceSettings(viewer), await getOwnLogo(viewer));
    } else {
      const order = await getVendorInvoice(viewer, id);
      if (order?.salesOrder?.invoiceNumber) bytes = await vendorInvoicePdf(order);
    }
    if (!bytes) continue;
    const one = await PDFDocument.load(bytes);
    for (const page of await all.copyPages(one, one.getPageIndices())) all.addPage(page);
  }
  if (!all.getPageCount()) return Response.json({ error: "Not found" }, { status: 404 });
  return new Response(new Uint8Array(await all.save()), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="Invoices.pdf"',
      "Cache-Control": "private, no-store",
    },
  });
}
