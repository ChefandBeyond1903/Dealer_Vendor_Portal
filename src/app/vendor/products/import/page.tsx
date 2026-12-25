import Link from "next/link";
import { ImportForm } from "@/components/ImportForm";
import { Portal } from "@/components/Portal";
import { requireCompanyType } from "@/lib/dal";

export default async function ImportProductsPage() {
  const viewer = await requireCompanyType("VENDOR", "products");
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <section className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4">
        <Link href="/vendor/products" className="text-sm text-indigo-600 underline">
          ← Back to products
        </Link>
        <h2 className="font-semibold">Import products from CSV</h2>
        <p className="text-sm text-zinc-600">
          Start from the{" "}
          <a href="/product-template.csv" download className="text-indigo-600 underline">
            template
          </a>
          . A model number you already have is updated, and blank cells leave its values as they are. New products
          need a model number, description and list price. Spec sheets are added by editing a product.
        </p>
        <ImportForm />
      </section>
    </Portal>
  );
}
