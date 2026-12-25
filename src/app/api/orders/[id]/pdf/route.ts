import { can } from "@/lib/permissions";
import { getOrderForPdf, getViewer } from "@/lib/dal";
import { purchaseOrderPdf } from "@/lib/purchaseOrderPdf";
import { storeDetails } from "@/lib/store";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  const allowed = viewer && (viewer.company.type === "VENDOR" ? can(viewer, "sales_orders") : can(viewer, "purchase_orders", "bills"));
  const order = allowed ? await getOrderForPdf(viewer, (await params).id) : null;
  if (!order) return Response.json({ error: "Not found" }, { status: 404 });
  return new Response(new Uint8Array(await purchaseOrderPdf({ ...order, vendor: storeDetails(order.vendor, order.warehouse) })), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="PO-${order.number}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
