import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderBuilder } from "@/components/OrderBuilder";
import { Portal } from "@/components/Portal";
import { getDocument, getOrderForm, requireCompanyType } from "@/lib/dal";
import { orderBuyer } from "@/lib/orderBuyer";

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ vendor?: string; warehouse?: string; invoice?: string }> }) {
  const viewer = await requireCompanyType("DEALER", "purchase_orders");
  const { vendor, warehouse, invoice } = await searchParams;
  const form = typeof vendor === "string" ? await getOrderForm(viewer, vendor) : null;
  if (!form) notFound();
  // Coming from an invoice, its items from this vendor are filled in.
  const source = typeof invoice === "string" ? await getDocument(viewer, invoice) : null;
  const lines = (source?.lines ?? []).flatMap((l) => {
    const product = form.products.find((p) => p.modelNumber.toLowerCase() === l.modelNumber.toLowerCase());
    return product ? [{ productId: product.id, quantity: l.quantity, project: source!.customerCompany || source!.customerName }] : [];
  });
  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <Link href="/dealer/orders" className="text-sm text-indigo-600 underline">
        ← All orders
      </Link>
      <h1 className="text-xl font-semibold">New purchase order</h1>
      {form.warehouses.length === 0 ? (
        <p className="card p-4 text-sm text-zinc-500">{form.vendorName} has no warehouses yet, so nothing can be ordered.</p>
      ) : (
        <OrderBuilder
          id={randomUUID()}
          {...form}
          buyer={await orderBuyer(viewer)}
          initial={{ warehouseId: form.warehouses.find((w) => w.id === warehouse)?.id ?? "", note: "", lines }}
          documentId={source?.id}
        />
      )}
    </Portal>
  );
}
