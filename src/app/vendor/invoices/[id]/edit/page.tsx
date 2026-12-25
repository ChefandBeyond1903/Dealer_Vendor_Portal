import Link from "next/link";
import { notFound } from "next/navigation";
import { VendorInvoiceEditForm } from "@/components/InvoiceActions";
import { Portal } from "@/components/Portal";
import { getVendorInvoice, listOwnChoices, requireCompanyType } from "@/lib/dal";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ add?: string }>;
}) {
  const viewer = await requireCompanyType("VENDOR", "invoices");
  const order = await getVendorInvoice(viewer, (await params).id);
  if (!order?.salesOrder?.invoiceNumber) notFound();
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <Link href={`/vendor/invoices/${order.id}`} className="text-sm text-indigo-600 underline">
        ← Back
      </Link>
      <h1 className="text-xl font-semibold">Edit invoice {order.salesOrder.invoiceNumber}</h1>
      <VendorInvoiceEditForm
        orderId={order.id}
        lines={order.lines.map((l) => ({
          id: l.id, modelNumber: l.modelNumber, description: l.description, quantity: l.quantity, unitCostCents: l.unitCostCents,
        }))}
        choices={await listOwnChoices(viewer)}
        shippingCents={order.freightCents ?? 0}
        adding={!!(await searchParams).add}
      />
    </Portal>
  );
}
