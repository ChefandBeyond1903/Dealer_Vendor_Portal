import { notFound } from "next/navigation";
import { Portal } from "@/components/Portal";
import { ProductForm } from "@/components/ProductForm";
import { getOwnProduct, requireCompanyType } from "@/lib/dal";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireCompanyType("VENDOR", "products");
  const p = await getOwnProduct(viewer, (await params).id);
  if (!p) notFound();

  const money = (cents: number | null) => (cents == null ? "" : (cents / 100).toFixed(2));
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">Edit {p.modelNumber}</h2>
        <ProductForm
          id={p.id}
          active={p.active}
          specSheet={p.specSheet?.fileName}
          initial={{
            modelNumber: p.modelNumber,
            description: p.description,
            listPriceCents: money(p.listPriceCents),
            mapPriceCents: money(p.mapPriceCents),
            umrpCents: money(p.umrpCents),
            weightLb: String(p.weightLb ?? ""),
            widthIn: String(p.widthIn ?? ""),
            depthIn: String(p.depthIn ?? ""),
            heightIn: String(p.heightIn ?? ""),
          }}
        />
      </section>
    </Portal>
  );
}
