import { Portal } from "@/components/Portal";
import { ProductTable } from "@/components/ProductTable";
import { listDealerProducts, requireCompanyType } from "@/lib/dal";

type Params = { q?: string | string[]; vendor?: string | string[] };

const MINE = "My product";
const one = (v?: string | string[]) => (typeof v === "string" ? v.trim().slice(0, 100) : "");

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const viewer = await requireCompanyType("DEALER", "products");
  const params = await searchParams;
  const { products, vendors, mine } = await listDealerProducts(viewer);
  // A link can arrive already filtered; an id that isn't approved matches nothing.
  const vendor = vendors.find((v) => v.id === one(params.vendor))?.name ?? "";
  const onHand = new Map(mine.map((i) => [i.modelKey, i.quantity]));
  // Stock of a vendor's product shows on that product's row, not twice.
  const listed = new Set(products.map((p) => p.modelNumber.toLowerCase()));

  const rows = [
    ...products.map((p) => ({
      ...p,
      href: `/dealer/catalog/${p.id}`,
      onHand: onHand.get(p.modelNumber.toLowerCase()),
    })),
    ...mine
      .filter((i) => !listed.has(i.modelKey))
      .map((i) => ({
        id: i.id,
        href: `/dealer/inventory/${i.id}`,
        modelNumber: i.modelNumber,
        sku: i.sku,
        category: i.category,
        description: i.description,
        vendorName: MINE,
        netCostCents: i.costCents,
        sellingCents: i.priceCents,
        onHand: i.quantity,
        listPriceCents: null,
        mapPriceCents: null,
        umrpCents: null,
        weightLb: null,
        widthIn: null,
        depthIn: null,
        heightIn: null,
        active: true,
        specSheet: null,
      })),
  ];

  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <ProductTable
        kind="DEALER"
        products={rows}
        vendorNames={[...vendors.map((v) => v.name), MINE]}
        initialSearch={one(params.q)}
        initialVendor={vendor}
      />
    </Portal>
  );
}
