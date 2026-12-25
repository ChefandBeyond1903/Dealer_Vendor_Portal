import { Portal } from "@/components/Portal";
import { ProductForm } from "@/components/ProductForm";
import { requireCompanyType } from "@/lib/dal";

export default async function NewProductPage() {
  const viewer = await requireCompanyType("VENDOR", "products");
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">Add product</h2>
        <ProductForm />
      </section>
    </Portal>
  );
}
