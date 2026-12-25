import { notFound } from "next/navigation";
import { ItemForm } from "@/components/ItemForms";
import { Portal } from "@/components/Portal";
import { getInventoryItem, requireCompanyType } from "@/lib/dal";

export default async function EditItemPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireCompanyType("DEALER", "inventory");
  const item = await getInventoryItem(viewer, (await params).id);
  if (!item) notFound();
  const money = (cents: number | null) => (cents == null ? "" : (cents / 100).toFixed(2));
  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">Edit {item.modelNumber}</h2>
        <ItemForm
          id={item.id}
          initial={{
            modelNumber: item.modelNumber,
            sku: item.sku,
            category: item.category,
            description: item.description,
            quantity: String(item.quantity),
            costCents: money(item.costCents),
            priceCents: money(item.priceCents),
            location: item.location,
          }}
        />
      </section>
    </Portal>
  );
}
