"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DealerStock } from "@/components/DealerStock";
import { DeleteProductButton } from "@/components/DeleteProductButton";
import { Pager } from "@/components/Pager";
import { SortTh } from "@/components/SortTh";
import { EmptyRow } from "@/components/TableState";
import { formatMoney } from "@/lib/money";
import { matchesSearch } from "@/lib/search";
import { usePaged } from "@/lib/usePaged";
import { useSort } from "@/lib/useSort";

/* The POS's product list, for a vendor's own products and a dealer's catalog. */

type Product = {
  id: string;
  modelNumber: string;
  sku: string;
  category: string;
  description: string;
  /** Null on a dealer's own products. */
  listPriceCents: number | null;
  mapPriceCents: number | null;
  umrpCents: number | null;
  weightLb: number | null;
  widthIn: number | null;
  depthIn: number | null;
  heightIn: number | null;
  active: boolean;
  specSheet: { fileName: string } | null;
  /** Dealer's view. */
  vendorName?: string;
  netCostCents?: number | null;
  sellingCents?: number | null;
  onHand?: number;
  href?: string;
  stock?: { available: number; onOrder: number; eta: string | null; warehouse: { name: string } }[];
  /** Vendor's view. */
  totals?: { available: number; onOrder: number };
};

type Key = "model" | "sku" | "description" | "vendor" | "category" | "cost" | "selling" | "list" | "map" | "umrp" | "stock";

const available = (p: Product) => p.totals?.available ?? p.stock?.reduce((sum, s) => sum + s.available, 0) ?? p.onHand ?? 0;
const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
const price = (cents: number | null | undefined) => (cents == null ? "—" : formatMoney(cents));

function size(p: Product) {
  const sides = [p.widthIn, p.depthIn, p.heightIn];
  return [
    p.weightLb != null && `Weight: ${p.weightLb} lb`,
    sides.some((n) => n != null) && `W × D × H: ${sides.map((n) => n ?? "—").join(" × ")} in`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function ProductTable({
  kind,
  products,
  vendorNames = [],
  initialSearch = "",
  initialVendor = "",
}: {
  kind: "VENDOR" | "DEALER";
  products: Product[];
  vendorNames?: string[];
  initialSearch?: string;
  initialVendor?: string;
}) {
  const dealer = kind === "DEALER";
  const router = useRouter();
  const hrefOf = (p: Product) => p.href ?? `/vendor/products/${p.id}`;
  const [q, setQ] = useState(initialSearch);
  const [vendor, setVendor] = useState(initialVendor);
  const [category, setCategory] = useState("");

  const vq = vendor.trim().toLowerCase();
  const filtered = products.filter(
    (p) =>
      (!vq || (p.vendorName ?? "").toLowerCase().includes(vq)) &&
      (!category || p.category === category) &&
      (!q.trim() || matchesSearch(q.trim(), [p.modelNumber, p.sku, p.description, p.category, p.vendorName])),
  );
  const { sorted, sortKey, sortDir, sortBy } = useSort<Product, Key>(filtered, (p, key) => {
    switch (key) {
      case "model":
        return p.modelNumber;
      case "sku":
        return p.sku || null;
      case "description":
        return p.description;
      case "vendor":
        return p.vendorName;
      case "category":
        return p.category || null;
      case "cost":
        return p.netCostCents;
      case "selling":
        return p.sellingCents ?? p.listPriceCents;
      case "list":
        return p.listPriceCents;
      case "map":
        return p.mapPriceCents;
      case "umrp":
        return p.umrpCents;
      case "stock":
        return available(p);
    }
  });
  const pg = usePaged(sorted);
  const categories = unique(products.map((p) => p.category));

  const head = (key: Key, label: string, right = false) => (
    <SortTh sortKey={key} activeKey={sortKey} dir={sortDir} onSort={sortBy} align={right ? "right" : "left"} className={`px-3 py-2.5 ${right ? "text-right" : ""}`}>
      {label}
    </SortTh>
  );
  const money = "whitespace-nowrap px-3 py-2.5 text-right tabular-nums";

  return (
    <div className="w-full">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Products</h1>
        <input className="input max-w-xs" type="search" placeholder="Search model #, SKU, description…" aria-label="Search products" value={q} onChange={(e) => setQ(e.target.value)} />
        {dealer && (
          <>
            <input className="input max-w-52" list="vendor-filter" placeholder="Vendor — type or pick…" aria-label="Filter by vendor" value={vendor} onChange={(e) => setVendor(e.target.value)} />
            <datalist id="vendor-filter">
              {unique(vendorNames).map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </>
        )}
        <select className="input w-auto" aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <span className="text-sm text-zinc-500">{filtered.length === 1 ? "1 product" : `${filtered.length} products`}</span>
        {dealer && (
          <Link href="/dealer/inventory/new" className="btn-primary ml-auto">
            + New product
          </Link>
        )}
        {!dealer && (
          <span className="ml-auto flex flex-wrap gap-2">
            <Link href="/vendor/products/import" className="btn-secondary">
              Import CSV
            </Link>
            <Link href="/vendor/products/new" className="btn-primary">
              + New product
            </Link>
          </span>
        )}
      </div>
      <Pager {...pg} className="mb-2 justify-end" />

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              {head("model", "Model #")}
              {head("sku", "SKU #")}
              {head("description", "Description")}
              {dealer && head("vendor", "Vendor")}
              {head("category", "Category")}
              {dealer && head("cost", "Your cost", true)}
              {dealer && head("selling", "Selling price", true)}
              {head("list", "List", true)}
              {head("map", "MAP", true)}
              {head("umrp", "UMRP", true)}
              {head("stock", "In stock", !dealer)}
              <th className="px-3 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {pg.total === 0 ? (
              <EmptyRow colSpan={12}>{products.length ? "No products match your search." : "No products yet."}</EmptyRow>
            ) : (
              pg.pageItems.map((p) => (
                <tr
                  key={p.id}
                  // Clicking a row opens it, as in the POS; links and buttons keep their own job.
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest("a,button,form")) router.push(hrefOf(p));
                  }}
                  className={`cursor-pointer align-top hover:bg-zinc-50 ${p.active ? "" : "opacity-50"}`}
                >
                  <td className="px-3 py-2.5 font-semibold">
                    <Link href={hrefOf(p)}>{p.modelNumber}</Link>
                  </td>
                  <td className="px-3 py-2.5 text-zinc-500">{p.sku || "—"}</td>
                  <td className="px-3 py-2.5">
                    {p.description}
                    {!p.active && <span className="ml-2 text-xs text-zinc-400">(inactive)</span>}
                    {size(p) && <span className="block text-xs text-zinc-500">{size(p)}</span>}
                    {p.specSheet && (
                      <a href={`/api/products/${p.id}/specsheet`} target="_blank" className="block text-xs text-indigo-600 underline">
                        Spec sheet (PDF)
                      </a>
                    )}
                  </td>
                  {dealer && <td className="px-3 py-2.5 text-zinc-500">{p.vendorName}</td>}
                  <td className="px-3 py-2.5 text-zinc-500">{p.category || "—"}</td>
                  {dealer && <td className={money}>{price(p.netCostCents)}</td>}
                  {dealer && (
                    // Grey until the dealer sets their own: it sells at list.
                    <td className={`${money} ${p.sellingCents == null ? "text-zinc-400" : "font-medium"}`}>{price(p.sellingCents ?? p.listPriceCents)}</td>
                  )}
                  <td className={money}>{price(p.listPriceCents)}</td>
                  <td className={`${money} text-zinc-500`}>{price(p.mapPriceCents)}</td>
                  <td className={`${money} text-zinc-500`}>{price(p.umrpCents)}</td>
                  {dealer ? (
                    <td className="px-3 py-2.5 text-xs">
                      {p.stock && <DealerStock stock={p.stock} />}
                      {p.onHand !== undefined && <span className="block font-medium">You have {p.onHand}</span>}
                    </td>
                  ) : (
                    <td className="px-3 py-2.5 text-right">
                      <span className={available(p) <= 0 ? "text-red-500" : ""}>{available(p)}</span>
                      {!!p.totals?.onOrder && <span className="block text-xs text-zinc-500">{p.totals.onOrder} on order</span>}
                    </td>
                  )}
                  {dealer && (
                    <td className="px-3 py-2.5 text-right">
                      <Link href={hrefOf(p)} className="rounded-md border border-zinc-300 px-3 py-1 text-sm">
                        Edit
                      </Link>
                    </td>
                  )}
                  {!dealer && (
                    <td className="px-3 py-2.5">
                      <span className="flex justify-end gap-2">
                        <Link href={`/vendor/products/${p.id}/stock`} className="rounded-md border border-zinc-300 px-3 py-1 text-sm">
                          Stock
                        </Link>
                        <Link href={`/vendor/products/${p.id}`} className="rounded-md border border-zinc-300 px-3 py-1 text-sm">
                          Edit
                        </Link>
                        <DeleteProductButton id={p.id} modelNumber={p.modelNumber} />
                      </span>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
