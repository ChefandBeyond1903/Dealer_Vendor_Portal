import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Portal } from "@/components/Portal";
import { PurchaseBuilder } from "@/components/PurchaseForms";
import { listOwnChoices, listSuppliers, listWarehouses, requireCompanyType } from "@/lib/dal";

export default async function NewPurchasePage() {
  const viewer = await requireCompanyType("VENDOR", "purchasing");
  const [warehouses, products, suppliers] = await Promise.all([listWarehouses(viewer), listOwnChoices(viewer), listSuppliers(viewer)]);
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <Link href="/vendor/purchasing" className="text-sm text-indigo-600 underline">
        ← Purchase orders
      </Link>
      <h1 className="text-xl font-semibold">New purchase order</h1>
      {warehouses.length === 0 ? (
        <p className="text-sm">Add a warehouse first, under Inventory → Warehouses.</p>
      ) : (
        <PurchaseBuilder
          id={randomUUID()}
          warehouses={warehouses.map(({ id, name }) => ({ id, name }))}
          products={products.map(({ id, modelNumber, description }) => ({ id, modelNumber, description }))}
          suppliers={suppliers}
        />
      )}
    </Portal>
  );
}
