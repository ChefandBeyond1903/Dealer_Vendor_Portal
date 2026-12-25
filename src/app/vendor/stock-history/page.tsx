import Link from "next/link";
import { Portal } from "@/components/Portal";
import { StockHistory } from "@/components/StockHistory";
import { listStockHistory, requireCompanyType } from "@/lib/dal";

export default async function StockHistoryPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const viewer = await requireCompanyType("VENDOR", "stock");
  const page = Math.max(1, Math.min(10000, Math.trunc(Number((await searchParams).page)) || 1));
  const { changes, more } = await listStockHistory(viewer, { page });
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <Link href="/vendor/products" className="text-sm text-indigo-600 underline">
        ← Back to products
      </Link>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-2 font-semibold">Stock history</h2>
        <StockHistory changes={changes} />
        <p className="mt-2 flex gap-4 text-sm">
          {page > 1 && (
            <Link href={`/vendor/stock-history?page=${page - 1}`} className="text-indigo-600 underline">
              ← Newer
            </Link>
          )}
          {more && (
            <Link href={`/vendor/stock-history?page=${page + 1}`} className="text-indigo-600 underline">
              Older →
            </Link>
          )}
        </p>
      </section>
    </Portal>
  );
}
