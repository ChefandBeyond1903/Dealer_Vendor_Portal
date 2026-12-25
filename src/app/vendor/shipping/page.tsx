import Link from "next/link";
import { Portal } from "@/components/Portal";
import { ShippingForm } from "@/components/ShippingForm";
import { getOwnShipping, requireCompanyType } from "@/lib/dal";

export default async function ShippingPage() {
  const viewer = await requireCompanyType("VENDOR", "shipping");
  const rule = await getOwnShipping(viewer);

  // Back into what was typed: dollars for amounts, plain numbers for units.
  const level = (n: number) => (rule?.basis === "AMOUNT" ? (n / 100).toFixed(2) : String(n));
  const initial: Record<string, string> = rule
    ? { basis: rule.basis, freeFrom: rule.freeFrom == null ? "" : level(rule.freeFrom) }
    : {};
  rule?.rates.forEach((r, i) => {
    initial[`from${i}`] = level(r.minimum);
    initial[`cost${i}`] = (r.costCents / 100).toFixed(2);
  });
  const rows = Math.min(20, Math.max(5, (rule?.rates.length ?? 0) + 2));

  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <Link href="/vendor" className="text-sm text-indigo-600 underline">
        ← Back to products
      </Link>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">Shipping rates and free freight</h2>
        <ShippingForm initial={initial} rows={rows} />
      </section>
    </Portal>
  );
}
