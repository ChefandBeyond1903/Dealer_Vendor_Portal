import { can } from "@/lib/permissions";
import { notFound } from "next/navigation";
import { DealerStock } from "@/components/DealerStock";
import { SellingPriceForm } from "@/components/ItemForms";
import { Portal } from "@/components/Portal";
import { ProductDetails } from "@/components/ProductDetails";
import { getCatalogProduct, requireCompanyType } from "@/lib/dal";

/** A vendor's product: everything to read, and only the selling price to change. */
export default async function CatalogProductPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireCompanyType("DEALER", "products");
  const product = await getCatalogProduct(viewer, (await params).id);
  if (!product) notFound();

  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <section className="card space-y-3 p-4 text-sm">
        <h2 className="text-base font-semibold">{product.modelNumber}</h2>
        <p className="text-zinc-500">
          {product.vendorName}
          {product.category && ` · ${product.category}`} · Only the vendor can change these details.
        </p>
        <ProductDetails product={product} />
        <DealerStock stock={product.stock} />
      </section>
      <section className="card p-4">
        {can(viewer, "prices") && <SellingPriceForm productId={product.id} initial={product.sellingCents == null ? "" : (product.sellingCents / 100).toFixed(2)} />}
      </section>
    </Portal>
  );
}
