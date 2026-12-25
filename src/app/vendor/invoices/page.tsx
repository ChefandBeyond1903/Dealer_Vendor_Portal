import { Portal } from "@/components/Portal";
import { VendorInvoiceTable } from "@/components/VendorInvoiceTable";
import { listVendorInvoices, requireCompanyType } from "@/lib/dal";

export default async function VendorInvoicesPage() {
  const viewer = await requireCompanyType("VENDOR");
  const rows = (await listVendorInvoices(viewer)).map((s) => ({
    orderId: s.purchaseOrderId,
    salesOrderId: s.id,
    invoiceNumber: s.invoiceNumber!,
    dealer: s.purchaseOrder.dealer.name,
    salesOrder: s.number,
    po: s.purchaseOrder.number,
    date: s.invoiceDate,
    termsDays: s.termsDays,
    due: s.dueDate,
    totalCents: s.purchaseOrder.subtotalCents + (s.purchaseOrder.freightCents ?? 0),
  }));
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <VendorInvoiceTable rows={rows} />
    </Portal>
  );
}
