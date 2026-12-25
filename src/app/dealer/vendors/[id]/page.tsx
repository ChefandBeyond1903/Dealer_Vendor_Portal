import Link from "next/link";
import { notFound } from "next/navigation";
import { Portal } from "@/components/Portal";
import { getApprovedCatalog, requireCompanyType } from "@/lib/dal";
import { describeRule } from "@/lib/shipping";
import { DealerStock } from "@/components/DealerStock";
import { EstimateForm, QuantityInput } from "@/components/EstimateForm";
import { ProductDetails } from "@/components/ProductDetails";

export default async function VendorCatalogPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireCompanyType("DEALER", ["vendors","products"]);
  const vendor = await getApprovedCatalog(viewer, (await params).id);
  if (!vendor) notFound();

  return (
    <Portal viewer={viewer} title="Dealer portal">
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <Link href="/dealer" className="text-sm text-indigo-600 underline">
          ← All vendors
        </Link>
        <h2 className="my-2 font-semibold">{vendor.name} products</h2>
        {vendor.products.length === 0 && <p className="text-sm text-zinc-500">No products yet.</p>}
        <EstimateForm vendorId={vendor.id} rule={describeRule(vendor.shippingRule)}>
          <ul className="divide-y divide-zinc-100 text-sm">
            {vendor.products.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start gap-2 py-2">
                <div className="min-w-0 flex-1 basis-64">
                  <ProductDetails product={p} />
                  <DealerStock stock={p.stock} />
                </div>
                <QuantityInput id={p.id} label={p.modelNumber} />
              </li>
            ))}
          </ul>
        </EstimateForm>
      </section>
    </Portal>
  );
}
