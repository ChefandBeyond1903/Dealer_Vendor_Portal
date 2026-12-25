import { Portal } from "@/components/Portal";
import { can } from "@/lib/permissions";
import { ProductTable } from "@/components/ProductTable";
import { decideAccess } from "@/app/connections";
import { listDealerRequests, listOwnProducts, requireCompanyType, stockTotals } from "@/lib/dal";

const card = "rounded-lg border border-zinc-200 bg-white p-4";
const button = "rounded-md border border-zinc-300 px-3 py-1 text-sm";

export default async function VendorPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const viewer = await requireCompanyType("VENDOR", ["dealers","products"]);
  const { q: raw } = await searchParams;
  const q = typeof raw === "string" ? raw.trim().slice(0, 100) : "";
  // Each half of this page has its own permission; what isn't allowed isn't read.
  const dealers = can(viewer, "dealers");
  const catalog = can(viewer, "products");
  const [requests, products] = await Promise.all([
    dealers ? listDealerRequests(viewer) : [],
    catalog ? listOwnProducts(viewer) : [],
  ]);
  const stock = await stockTotals(viewer, products.map((p) => p.id));
  const waiting = requests.filter((r) => r.status === "PENDING");
  const others = requests.filter((r) => r.status !== "PENDING");

  return (
    <Portal viewer={viewer} title="Vendor portal">
      {dealers && <section className={card}>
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
      </section>}

      {catalog && <ProductTable
        kind="VENDOR"
        initialSearch={q}
        products={products.map((p) => ({ ...p, totals: stock.get(p.id) ?? { available: 0, onOrder: 0 } }))}
      />}
    </Portal>
  );
}
