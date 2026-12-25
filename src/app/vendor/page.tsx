import Link from "next/link";
import { decideAccess } from "@/app/connections";
import { DealerForm } from "@/components/DealerForm";
import { Portal } from "@/components/Portal";
import { DealerPricingForm } from "@/components/PricingForms";
import { listBuyingGroups, listDealerRequests, requireCompanyType } from "@/lib/dal";
import { dealerDetails } from "@/lib/dealerDetails";
import { can } from "@/lib/permissions";
import { effectiveDiscount, formatPercent } from "@/lib/pricing";

export default async function DealersPage() {
  const viewer = await requireCompanyType("VENDOR", "dealers");
  // Groups and discounts need their own permission.
  const pricing = can(viewer, "pricing");
  const [requests, groups] = await Promise.all([listDealerRequests(viewer), pricing ? listBuyingGroups(viewer) : []]);
  const choices = groups.map((g) => ({ id: g.id, name: g.name, discountBps: g.discountBps }));
  const waiting = requests.filter((r) => r.status === "PENDING");
  const others = requests.filter((r) => r.status !== "PENDING");

  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">Dealers</h1>
        {pricing && (
          <Link href="/vendor/pricing" className="btn-secondary">
            Buying groups
          </Link>
        )}
      </div>
      {requests.length === 0 && <p className="card p-4 text-sm text-zinc-500">No dealer has asked for access yet.</p>}
      {[...waiting, ...others].map((r) => {
        const approved = r.status === "APPROVED";
        const dealer = approved ? dealerDetails(r.dealer, r) : r.dealer;
        const group = choices.find((g) => g.id === r.groupId);
        return (
          <section key={r.id} className="card space-y-3 p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-semibold">{dealer.name}</span>
              <span className={r.status === "PENDING" ? "text-amber-700" : "text-zinc-500"}>
                {r.status === "PENDING" ? "Waiting for your approval" : approved ? "Approved" : "Not approved"}
              </span>
              <span className="ml-auto flex gap-2">
                {(["APPROVED", "DECLINED"] as const)
                  .filter((s) => s !== r.status)
                  .map((s) => (
                    <form key={s} action={decideAccess}>
                      <input type="hidden" name="connectionId" value={r.id} />
                      <input type="hidden" name="status" value={s} />
                      <button className={s === "APPROVED" ? "btn-primary" : "btn-ghost"}>
                        {s === "APPROVED" ? "Approve" : approved ? "Remove access" : "Decline"}
                      </button>
                    </form>
                  ))}
              </span>
            </div>
            {approved && (
              <>
                <p className="text-zinc-500">
                  {[dealer.contactName, dealer.phone, dealer.email].filter(Boolean).join(" · ") || "No contact details yet."}
                  {pricing && (
                    <span className="block">
                      {group ? `Buying group: ${group.name}` : "No buying group"} · gets {formatPercent(effectiveDiscount(r))} off list
                    </span>
                  )}
                </p>
                {pricing && (
                  <DealerPricingForm connectionId={r.id} groupId={r.groupId} discountBps={r.discountBps} termsDays={r.termsDays} groups={choices} />
                )}
                <details>
                  <summary className="cursor-pointer font-medium text-indigo-600">Edit dealer details</summary>
                  <div className="pt-3">
                    <DealerForm
                      key={r.id}
                      connectionId={r.id}
                      notes={r.notes}
                      values={{
                        contactName: dealer.contactName ?? "",
                        phone: dealer.phone ?? "",
                        email: dealer.email ?? "",
                        address: dealer.address ?? "",
                        city: dealer.city ?? "",
                        state: dealer.state ?? "",
                        zip: dealer.zip ?? "",
                      }}
                    />
                  </div>
                </details>
              </>
            )}
          </section>
        );
      })}
    </Portal>
  );
}
