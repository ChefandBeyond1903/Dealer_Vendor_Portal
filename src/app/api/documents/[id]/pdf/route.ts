import { can } from "@/lib/permissions";
import { getDocument, getInvoiceSettings, getOwnLogo, getViewer } from "@/lib/dal";
import { documentPdf } from "@/lib/documentPdf";

/** A dealer's own quote or invoice as a PDF download. Anyone else gets a 404. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Not signed in" }, { status: 401 });
  const doc = await getDocument(viewer, (await params).id);
  if (!doc || !can(viewer, doc.kind === "QUOTE" ? "quotes" : "invoices")) return Response.json({ error: "Not found" }, { status: 404 });
  const file = `${doc.kind === "QUOTE" ? "Quote" : "Invoice"}-${doc.number}.pdf`;
  return new Response(new Uint8Array(await documentPdf(doc, await getInvoiceSettings(viewer), await getOwnLogo(viewer))), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
