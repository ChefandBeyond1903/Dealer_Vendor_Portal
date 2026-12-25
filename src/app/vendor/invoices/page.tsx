import { DocumentTable } from "@/components/DocumentTable";
import { Portal } from "@/components/Portal";
import { listVendorInvoices, requireCompanyType } from "@/lib/dal";
import { businessDay } from "@/lib/terms";

export default async function VendorInvoicesPage() {
  const viewer = await requireCompanyType("VENDOR", "invoices");
  const rows = (await listVendorInvoices(viewer)).map((s) => ({
    id: s.purchaseOrderId,
    number: s.number,
    label: s.invoiceNumber!,
    date: s.invoiceDate,
    due: s.dueDate,
    customer: s.purchaseOrder.dealer.name,
    search: [s.purchaseOrder.dealer.name, `SO ${s.number}`, `PO ${s.purchaseOrder.number}`, s.purchaseOrder.warehouse.name].join(" "),
    totalCents: s.purchaseOrder.subtotalCents + (s.purchaseOrder.freightCents ?? 0),
    paidCents: s.amountPaidCents,
    converted: false,
  }));
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <DocumentTable kind="INVOICE" vendor rows={rows} today={businessDay()} />
    </Portal>
  );
}
