import Link from "next/link";
import { Portal } from "@/components/Portal";
import { DealerPricingForm, DeleteGroupButton, GroupForm } from "@/components/PricingForms";
import { listBuyingGroups, listDealerPricing, requireCompanyType } from "@/lib/dal";
import { effectiveDiscount, formatPercent } from "@/lib/pricing";

const card = "rounded-lg border border-zinc-200 bg-white p-4";

export default async function PricingPage() {
  const viewer = await requireCompanyType("VENDOR", "pricing");
  const [groups, dealers] = await Promise.all([listBuyingGroups(viewer), listDealerPricing(viewer)]);
  const choices = groups.map((g) => ({ id: g.id, name: g.name, discountBps: g.discountBps }));

  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <Link href="/vendor" className="text-sm text-indigo-600 underline">
        ← Back to products
      </Link>
      <section className={card}>
        <h2 className="mb-2 font-semibold">Buying groups</h2>
        <GroupForm />
        <ul className="divide-y divide-zinc-100">
          {groups.map((g) => (
            <li key={g.id} className="space-y-1 py-3">
              <p className="text-sm text-zinc-500">
                {g._count.dealers} {g._count.dealers === 1 ? "dealer" : "dealers"}
              </p>
              <GroupForm key={`${g.name}/${g.discountBps}`} group={g} />
              <DeleteGroupButton id={g.id} name={g.name} />
            </li>
          ))}
        </ul>
      </section>
      <section className={card}>
        <h2 className="mb-1 font-semibold">Dealers: discounts and payment terms</h2>
        <p className="text-sm text-zinc-500">A dealer&apos;s own discount replaces the group discount. Leave it blank to use the group&apos;s. Payment terms set the due date on bills for orders you ship.</p>
        {dealers.length === 0 && <p className="mt-2 text-sm text-zinc-500">No approved dealers yet.</p>}
        <ul className="divide-y divide-zinc-100">
          {dealers.map((d) => (
            <li key={d.id} className="space-y-1 py-3">
              <p className="text-sm">
                <span className="font-medium">{d.dealer.name}</span>
                <span className="text-zinc-500">
                  {" "}
                  · gets {formatPercent(effectiveDiscount(d))} off list
                  {d.discountBps != null ? " (own discount)" : d.groupId ? " (group)" : ""}
                </span>
              </p>
              <DealerPricingForm connectionId={d.id} groupId={d.groupId} discountBps={d.discountBps} termsDays={d.termsDays} groups={choices} />
            </li>
          ))}
        </ul>
      </section>
    </Portal>
  );
}
