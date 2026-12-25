import Link from "next/link";
import { notFound } from "next/navigation";
import { Portal } from "@/components/Portal";
import { StockForm } from "@/components/StockForms";
import { StockHistory } from "@/components/StockHistory";
import { getOwnProduct, listProductStock, listStockHistory, requireCompanyType } from "@/lib/dal";

const card = "rounded-lg border border-zinc-200 bg-white p-4";

export default async function ProductStockPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireCompanyType("VENDOR", "stock");
  const product = await getOwnProduct(viewer, (await params).id);
  if (!product) notFound();
  const [warehouses, { changes, more }] = await Promise.all([
    listProductStock(viewer, product.id),
    listStockHistory(viewer, { productId: product.id }),
  ]);

  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <Link href="/vendor/products" className="text-sm text-indigo-600 underline">
        ← Back to products
      </Link>
      <h2 className="break-words font-semibold">
        Stock: {product.modelNumber} <span className="font-normal text-zinc-500">{product.description}</span>
      </h2>
      {warehouses.length === 0 && (
        <p className={`${card} text-sm`}>
          <Link href="/vendor/warehouses" className="text-indigo-600 underline">
            Add a warehouse
          </Link>{" "}
          to start tracking stock.
        </p>
      )}
      {warehouses.map((w) => {
        const s = w.stock[0];
        return (
          <section key={w.id} className={card}>
            <h3 className="mb-2 font-medium">{w.name}</h3>
            <StockForm
              productId={product.id}
              warehouseId={w.id}
              available={s?.available ?? 0}
              onOrder={s?.onOrder ?? 0}
              eta={s?.eta ?? ""}
            />
          </section>
        );
      })}
      <section className={card}>
        <h3 className="mb-2 font-medium">History</h3>
        <StockHistory changes={changes} />
        {more && (
          <p className="text-sm text-zinc-500">
            Older changes are in{" "}
            <Link href="/vendor/stock-history" className="text-indigo-600 underline">
              stock history
            </Link>
            .
          </p>
        )}
      </section>
    </Portal>
  );
}
