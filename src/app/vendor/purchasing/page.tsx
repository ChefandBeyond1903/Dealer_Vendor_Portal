import Link from "next/link";
import { Portal } from "@/components/Portal";
import { PurchaseTable, WarehouseFilter } from "@/components/PurchaseTable";
import { listPurchases, listWarehouses, requireCompanyType } from "@/lib/dal";
import { businessDay } from "@/lib/terms";

export default async function PurchasingPage({ searchParams }: { searchParams: Promise<{ warehouse?: string }> }) {
  const viewer = await requireCompanyType("VENDOR", "purchasing");
  const { warehouse = "" } = await searchParams;
  const [rows, warehouses] = await Promise.all([listPurchases(viewer, warehouse), listWarehouses(viewer)]);
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">Purchase orders</h1>
        <WarehouseFilter warehouses={warehouses} value={warehouse} />
        <Link href="/vendor/purchasing/new" className="btn-primary">
          + New purchase order
        </Link>
      </div>
      <PurchaseTable rows={rows} today={businessDay()} />
    </Portal>
  );
}
