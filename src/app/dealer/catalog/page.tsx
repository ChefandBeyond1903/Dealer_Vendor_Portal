import Link from "next/link";
import { DealerStock } from "@/components/DealerStock";
import { Portal } from "@/components/Portal";
import { ProductDetails } from "@/components/ProductDetails";
import { CATALOG_PAGE, requireCompanyType, searchCatalog } from "@/lib/dal";

type Params = { q?: string | string[]; vendor?: string | string[]; page?: string | string[] };

const control = "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";
const one = (v?: string | string[]) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

export default async function CatalogPage({ searchParams }: { searchParams: Promise<Params> }) {
  const viewer = await requireCompanyType("DEALER");
  const params = await searchParams;
  const q = one(params.q);
  const vendorId = one(params.vendor);
  const page = Math.max(1, Math.min(10000, Math.trunc(Number(one(params.page))) || 1));
  const { products, total, vendors } = await searchCatalog(viewer, { q, vendorId, page });
  const pageLink = (n: number) => `/dealer/catalog?${new URLSearchParams({ q, vendor: vendorId, page: String(n) })}`;

  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-2 font-semibold">Catalog</h2>
        {vendors.length === 0 ? (
          <p className="text-sm text-zinc-500">
            No vendor has approved you yet.{" "}
            <Link href="/dealer" className="text-indigo-600 underline">
              Request access
            </Link>
          </p>
        ) : (
          <>
            <form key={`${q}/${vendorId}`} className="mb-2 flex flex-wrap gap-2">
              <input name="q" type="search" defaultValue={q} placeholder="Search model number or description" aria-label="Search" className={`${control} min-w-0 flex-1 basis-52`} />
              <select name="vendor" defaultValue={vendorId} aria-label="Vendor" className={control}>
                <option value="">All vendors</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              <button className={control}>Search</button>
            </form>
            <p className="text-sm text-zinc-500">{total === 1 ? "1 product" : `${total} products`}</p>
            <ul className="divide-y divide-zinc-100 text-sm">
              {products.map((p) => (
                <li key={p.id} className="py-3">
                  <p className="text-xs text-zinc-500">{p.vendorName}</p>
                  <ProductDetails product={p} />
                  <DealerStock stock={p.stock} />
                </li>
              ))}
            </ul>
            <p className="flex gap-4 text-sm">
              {page > 1 && (
                <Link href={pageLink(page - 1)} className="text-indigo-600 underline">
                  ← Previous
                </Link>
              )}
              {page * CATALOG_PAGE < total && (
                <Link href={pageLink(page + 1)} className="text-indigo-600 underline">
                  Next →
                </Link>
              )}
            </p>
          </>
        )}
      </section>
    </Portal>
  );
}
