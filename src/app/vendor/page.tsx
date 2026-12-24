import Link from "next/link";
import { Portal } from "@/components/Portal";
import { DeleteProductButton } from "@/components/DeleteProductButton";
import { ProductDetails } from "@/components/ProductDetails";
import { decideAccess } from "@/app/connections";
import { listDealerRequests, requireCompanyType, searchOwnProducts, stockTotals } from "@/lib/dal";

const card = "rounded-lg border border-zinc-200 bg-white p-4";
const button = "rounded-md border border-zinc-300 px-3 py-1 text-sm";

export default async function VendorPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const viewer = await requireCompanyType("VENDOR");
  const { q: raw } = await searchParams;
  const q = typeof raw === "string" ? raw.trim().slice(0, 100) : "";
  const [requests, { products, total }] = await Promise.all([
    listDealerRequests(viewer),
    searchOwnProducts(viewer, q),
  ]);
  const stock = await stockTotals(viewer, products.map((p) => p.id));
  const waiting = requests.filter((r) => r.status === "PENDING");
  const others = requests.filter((r) => r.status !== "PENDING");

  return (
    <Portal viewer={viewer} title="Vendor portal">
      <section className={card}>
        <h2 className="mb-2 font-semibold">Dealers</h2>
        {requests.length === 0 && <p className="text-sm text-zinc-500">No dealer has asked for access yet.</p>}
        <ul className="divide-y divide-zinc-100 text-sm">
          {[...waiting, ...others].map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="font-medium">{r.dealer.name}</span>
              <span className={r.status === "PENDING" ? "text-amber-700" : "text-zinc-500"}>
                {r.status === "PENDING" ? "Waiting for your approval" : r.status === "APPROVED" ? "Approved" : "Not approved"}
              </span>
              <span className="ml-auto flex gap-2">
                {(["APPROVED", "DECLINED"] as const)
                  .filter((s) => s !== r.status)
                  .map((s) => (
                    <form key={s} action={decideAccess}>
                      <input type="hidden" name="connectionId" value={r.id} />
                      <input type="hidden" name="status" value={s} />
                      <button className={button}>
                        {s === "APPROVED" ? "Approve" : r.status === "APPROVED" ? "Remove access" : "Decline"}
                      </button>
                    </form>
                  ))}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto font-semibold">Your products</h2>
          <Link href="/vendor/orders" className={button}>
            Orders
          </Link>
          <Link href="/vendor/pricing" className={button}>
            Pricing and terms
          </Link>
          <Link href="/vendor/shipping" className={button}>
            Shipping
          </Link>
          <Link href="/vendor/warehouses" className={button}>
            Warehouses
          </Link>
          <Link href="/vendor/stock-history" className={button}>
            Stock history
          </Link>
          <Link href="/vendor/products/import" className={button}>
            Import CSV
          </Link>
          <Link href="/vendor/products/new" className="rounded-md bg-indigo-600 px-3 py-1 text-sm font-medium text-white">
            Add product
          </Link>
        </div>
        <form className="mb-2 flex gap-2">
          <input
            key={q}
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Search model number or description"
            aria-label="Search products"
            className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
          />
          <button className={button}>Search</button>
          {q && (
            <Link href="/vendor" className={`${button} flex items-center`}>
              Clear
            </Link>
          )}
        </form>
        {total === 0 && <p className="text-sm text-zinc-500">{q ? "No products match your search." : "No products yet."}</p>}
        {total > products.length && (
          <p className="text-sm text-zinc-500">
            Showing the first {products.length} of {total}. Search to narrow the list.
          </p>
        )}
        <ul className="divide-y divide-zinc-100 text-sm">
          {products.map((p) => (
            <li key={p.id} className="flex flex-wrap items-start gap-2 py-2">
              <ProductDetails product={p} showStatus />
              <span className="text-zinc-500">
                Available {stock.get(p.id)?.available ?? 0} · On order {stock.get(p.id)?.onOrder ?? 0}
              </span>
              <span className="flex gap-2">
                <Link href={`/vendor/products/${p.id}/stock`} className={button}>
                  Stock
                </Link>
                <Link href={`/vendor/products/${p.id}`} className={button}>
                  Edit
                </Link>
                <DeleteProductButton id={p.id} modelNumber={p.modelNumber} />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </Portal>
  );
}
