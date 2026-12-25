import { Portal } from "@/components/Portal";
import { PurchaseTable, purchaseTotal, WarehouseFilter } from "@/components/PurchaseTable";
import { listPurchases, listWarehouses, requireCompanyType } from "@/lib/dal";
import { formatMoney } from "@/lib/money";
import { businessDay } from "@/lib/terms";

export default async function VendorBillsPage({ searchParams }: { searchParams: Promise<{ warehouse?: string }> }) {
  const viewer = await requireCompanyType("VENDOR", "purchasing");
  const { warehouse = "" } = await searchParams;
  const [all, warehouses] = await Promise.all([listPurchases(viewer, warehouse), listWarehouses(viewer)]);
  // Unpaid first, soonest due first.
  const rows = all
    .filter((p) => p.status === "RECEIVED")
    .sort((a, b) => Number(!!a.paidOn) - Number(!!b.paidOn) || (a.dueDate || "9").localeCompare(b.dueDate || "9"));
  const owed = rows.filter((p) => !p.paidOn).reduce((sum, p) => sum + purchaseTotal(p), 0);
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">Bills</h1>
        <p className="text-sm font-semibold text-amber-700">Unpaid {formatMoney(owed)}</p>
        <WarehouseFilter warehouses={warehouses} value={warehouse} />
      </div>
      <PurchaseTable rows={rows} bills today={businessDay()} />
    </Portal>
  );
}
