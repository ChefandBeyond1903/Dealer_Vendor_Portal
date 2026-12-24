import { AddProductForm } from "@/components/AddProductForm";
import { Portal } from "@/components/Portal";
import { decideAccess, deleteProduct } from "@/app/connections";
import { listDealerRequests, listOwnProducts, requireCompanyType } from "@/lib/dal";
import { formatMoney } from "@/lib/money";

const card = "rounded-lg border border-zinc-200 bg-white p-4";
const button = "rounded-md border border-zinc-300 px-3 py-1 text-sm";

export default async function VendorPage() {
  const viewer = await requireCompanyType("VENDOR");
  const [requests, products] = await Promise.all([listDealerRequests(viewer), listOwnProducts(viewer)]);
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
        <h2 className="mb-2 font-semibold">Your products</h2>
        <AddProductForm />
        {products.length === 0 && <p className="text-sm text-zinc-500">No products yet.</p>}
        <ul className="divide-y divide-zinc-100 text-sm">
          {products.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="text-zinc-500">{p.sku}</span>
              <span className="font-medium">{p.name}</span>
              {p.description && <span className="text-zinc-500">{p.description}</span>}
              <span className="ml-auto">{formatMoney(p.priceCents)}</span>
              <form action={deleteProduct}>
                <input type="hidden" name="productId" value={p.id} />
                <button className={`${button} text-red-600`}>Delete</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </Portal>
  );
}
