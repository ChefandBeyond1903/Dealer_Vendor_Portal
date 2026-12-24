import Link from "next/link";
import { notFound } from "next/navigation";
import { Portal } from "@/components/Portal";
import { getApprovedCatalog, requireCompanyType } from "@/lib/dal";
import { formatMoney } from "@/lib/money";

export default async function VendorCatalogPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireCompanyType("DEALER");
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
        <ul className="divide-y divide-zinc-100 text-sm">
          {vendor.products.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="text-zinc-500">{p.sku}</span>
              <span className="font-medium">{p.name}</span>
              {p.description && <span className="text-zinc-500">{p.description}</span>}
              <span className="ml-auto">{formatMoney(p.priceCents)}</span>
            </li>
          ))}
        </ul>
      </section>
    </Portal>
  );
}
