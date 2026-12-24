import { getOrderForPdf, getViewer } from "@/lib/dal";
import { purchaseOrderPdf } from "@/lib/purchaseOrderPdf";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  const order = viewer && (await getOrderForPdf(viewer, (await params).id));
  if (!order) return Response.json({ error: "Not found" }, { status: 404 });
  return new Response(new Uint8Array(await purchaseOrderPdf(order)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="PO-${order.number}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
