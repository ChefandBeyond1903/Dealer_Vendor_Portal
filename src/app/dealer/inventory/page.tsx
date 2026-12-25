import Link from "next/link";
import { DeleteItemButton } from "@/components/ItemForms";
import { Portal } from "@/components/Portal";
import { requireCompanyType, searchInventory } from "@/lib/dal";
import { formatMoney } from "@/lib/money";

const button = "rounded-md border border-zinc-300 px-3 py-1 text-sm";

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const viewer = await requireCompanyType("DEALER", "inventory");
  const { q: raw } = await searchParams;
  const q = typeof raw === "string" ? raw.trim().slice(0, 100) : "";
  const { items, total } = await searchInventory(viewer, q);

  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto font-semibold">My inventory</h2>
          <Link href="/dealer/inventory/new" className="rounded-md bg-indigo-600 px-3 py-1 text-sm font-medium text-white">
            Add product
          </Link>
        </div>
        <form key={q} className="mb-2 flex gap-2">
          <input name="q" type="search" defaultValue={q} placeholder="Search model number or description" aria-label="Search" className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm" />
          <button className={button}>Search</button>
        </form>
        {total === 0 && <p className="text-sm text-zinc-500">{q ? "No products match your search." : "No products yet."}</p>}
        {total > items.length && (
          <p className="text-sm text-zinc-500">
            Showing the first {items.length} of {total}. Search to narrow the list.
          </p>
        )}
        <ul className="divide-y divide-zinc-100 text-sm">
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-2 py-2">
              <div className="min-w-0 flex-1 basis-64 break-words">
                <p className="font-medium">{i.modelNumber}</p>
                <p>{i.description}</p>
                <p className="text-zinc-500">
                  <span className="text-zinc-900">{i.quantity} on hand</span>
                  {i.costCents != null && ` · Cost ${formatMoney(i.costCents)}`}
                  {i.priceCents != null && ` · Sell ${formatMoney(i.priceCents)}`}
                  {i.location && ` · ${i.location}`}
                </p>
              </div>
              <Link href={`/dealer/inventory/${i.id}`} className={button}>
                Edit
              </Link>
              <DeleteItemButton id={i.id} modelNumber={i.modelNumber} />
            </li>
          ))}
        </ul>
      </section>
    </Portal>
  );
}
