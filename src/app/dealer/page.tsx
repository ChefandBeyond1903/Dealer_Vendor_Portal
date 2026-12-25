import Link from "next/link";
import { Portal } from "@/components/Portal";
import { requestAccess } from "@/app/connections";
import { listVendorsFor, requireCompanyType } from "@/lib/dal";

export default async function DealerPage() {
  const viewer = await requireCompanyType("DEALER", "vendors");
  const vendors = await listVendorsFor(viewer);

  return (
    <Portal viewer={viewer} title="Dealer portal">
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-2 font-semibold">Vendors</h2>
        {vendors.length === 0 && <p className="text-sm text-zinc-500">No vendors have signed up yet.</p>}
        <ul className="divide-y divide-zinc-100 text-sm">
          {vendors.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="font-medium">{v.name}</span>
              <span className="ml-auto">
                {v.status === "APPROVED" ? (
                  <Link href={`/dealer/vendors/${v.id}`} className="text-indigo-600 underline">
                    View products
                  </Link>
                ) : v.status === "PENDING" ? (
                  <span className="text-amber-700">Waiting for approval</span>
                ) : (
                  <span className="flex items-center gap-2">
                    {v.status === "DECLINED" && <span className="text-zinc-500">Not approved</span>}
                    <form action={requestAccess}>
                      <input type="hidden" name="vendorId" value={v.id} />
                      <button className="rounded-md border border-zinc-300 px-3 py-1">
                        {v.status === "DECLINED" ? "Ask again" : "Request access"}
                      </button>
                    </form>
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </Portal>
  );
}
