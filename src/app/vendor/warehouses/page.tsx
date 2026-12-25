import Link from "next/link";
import { Portal } from "@/components/Portal";
import { WarehouseForm } from "@/components/StockForms";
import { listWarehouses, requireCompanyType } from "@/lib/dal";

const card = "rounded-lg border border-zinc-200 bg-white p-4";

export default async function WarehousesPage() {
  const viewer = await requireCompanyType("VENDOR", "stock");
  const warehouses = await listWarehouses(viewer);
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <Link href="/vendor/products" className="text-sm text-indigo-600 underline">
        ← Back to products
      </Link>
      {!viewer.warehouseId && (
        <section className={card}>
          <h2 className="mb-2 font-semibold">Add a warehouse</h2>
          <WarehouseForm />
        </section>
      )}
      <section className={card}>
        <h2 className="mb-2 font-semibold">{viewer.warehouseId ? "Your warehouse" : "Your warehouses"}</h2>
        {warehouses.length === 0 && <p className="text-sm text-zinc-500">No warehouses yet.</p>}
        <ul className="divide-y divide-zinc-100">
          {warehouses.map((w) => (
            <li key={w.id} className="space-y-1 py-3">
              <p className="text-sm text-zinc-500">
                {w.available} available · {w.onOrder} on order
              </p>
              {viewer.warehouseId ? (
                <p className="text-sm font-medium">{[w.name, w.address, w.city, w.state, w.zip, w.phone, w.fax && `Fax ${w.fax}`, w.email].filter(Boolean).join(" · ")}</p>
              ) : (
                <WarehouseForm store={w} />
              )}
            </li>
          ))}
        </ul>
      </section>
    </Portal>
  );
}
