import { Portal } from "@/components/Portal";
import { ProductTable } from "@/components/ProductTable";
import { listOwnProducts, requireCompanyType, stockTotals } from "@/lib/dal";

export default async function VendorProductsPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const viewer = await requireCompanyType("VENDOR", "products");
  const { q: raw } = await searchParams;
  const q = typeof raw === "string" ? raw.trim().slice(0, 100) : "";
  const products = await listOwnProducts(viewer);
  const stock = await stockTotals(viewer, products.map((p) => p.id));
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <ProductTable
        kind="VENDOR"
        initialSearch={q}
        products={products.map((p) => ({ ...p, totals: stock.get(p.id) ?? { available: 0, onOrder: 0 } }))}
      />
    </Portal>
  );
}
