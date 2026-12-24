import { formatMoney } from "@/lib/money";

type Product = {
  id: string;
  modelNumber: string;
  sku?: string;
  description: string;
  listPriceCents: number;
  mapPriceCents: number | null;
  umrpCents: number | null;
  weightLb: number | null;
  widthIn: number | null;
  depthIn: number | null;
  heightIn: number | null;
  active: boolean;
  specSheet: { fileName: string } | null;
  /** Set only in the dealer's view. */
  netCostCents?: number;
};

/** One product in a list. Wraps, so it fits a phone without side scrolling. */
export function ProductDetails({ product: p, showStatus }: { product: Product; showStatus?: boolean }) {
  const size = [p.widthIn, p.depthIn, p.heightIn];
  const facts = [
    p.netCostCents != null && ["Your cost", formatMoney(p.netCostCents)],
    ["List", formatMoney(p.listPriceCents)],
    p.mapPriceCents != null && ["MAP", formatMoney(p.mapPriceCents)],
    p.umrpCents != null && ["UMRP", formatMoney(p.umrpCents)],
    p.weightLb != null && ["Weight", `${p.weightLb} lb`],
    size.some((n) => n != null) && ["W × D × H", `${size.map((n) => n ?? "—").join(" × ")} in`],
  ].filter(Boolean) as [string, string][];

  return (
    <div className="min-w-0 flex-1 basis-64 break-words">
      <p>
        <span className="font-medium">{p.modelNumber}</span>
        {p.sku && <span className="ml-2 text-zinc-500">SKU {p.sku}</span>}
        {showStatus && !p.active && (
          <span className="ml-2 rounded bg-zinc-200 px-1.5 py-0.5 text-xs">Inactive</span>
        )}
      </p>
      <p>{p.description}</p>
      <p className="flex flex-wrap gap-x-3 text-zinc-500">
        {facts.map(([label, value]) => (
          <span key={label}>
            {label}: <span className="text-zinc-900">{value}</span>
          </span>
        ))}
        {p.specSheet && (
          <a href={`/api/products/${p.id}/specsheet`} target="_blank" className="text-indigo-600 underline">
            Spec sheet (PDF)
          </a>
        )}
      </p>
    </div>
  );
}
