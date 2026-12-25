import Link from "next/link";
import { Portal } from "@/components/Portal";
import { DeleteGroupButton, GroupForm } from "@/components/PricingForms";
import { listBuyingGroups, requireCompanyType } from "@/lib/dal";

const card = "rounded-lg border border-zinc-200 bg-white p-4";

export default async function PricingPage() {
  const viewer = await requireCompanyType("VENDOR", "pricing");
  const groups = await listBuyingGroups(viewer);

  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <Link href="/vendor" className="text-sm text-indigo-600 underline">
        ← Back to dealers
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
      <p className="text-sm text-zinc-500">
        Choose each dealer&apos;s group, discount and payment terms on the{" "}
        <Link href="/vendor" className="text-indigo-600 underline">
          Dealers
        </Link>{" "}
        page.
      </p>
    </Portal>
  );
}
