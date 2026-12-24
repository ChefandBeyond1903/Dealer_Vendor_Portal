import Link from "next/link";
import { PayBillButton } from "@/components/OrderActions";
import { Portal } from "@/components/Portal";
import { listBills, requireCompanyType } from "@/lib/dal";
import { formatMoney } from "@/lib/money";
import { businessDay, termsLabel } from "@/lib/terms";

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export default async function BillsPage() {
  const viewer = await requireCompanyType("DEALER");
  const bills = await listBills(viewer);
  const today = businessDay();
  const owed = bills.filter((b) => b.status === "OPEN").reduce((sum, b) => sum + b.amountCents, 0);

  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-1 font-semibold">Bills</h2>
        <p className="mb-2 text-sm text-zinc-500">Open balance: {formatMoney(owed)}</p>
        {bills.length === 0 && <p className="text-sm text-zinc-500">No bills yet.</p>}
        <ul className="divide-y divide-zinc-100 text-sm">
          {bills.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-2 py-2">
              <div className="min-w-0 flex-1 basis-56">
                <p>
                  <span className="font-medium">{b.vendor.name}</span> · {formatMoney(b.amountCents)}
                </p>
                <p className="text-zinc-500">
                  Sales order {b.salesOrderNumber} ·{" "}
                  <Link href={`/dealer/orders/${b.purchaseOrder.id}`} className="text-indigo-600 underline">
                    PO {b.purchaseOrder.number}
                  </Link>{" "}
                  · {termsLabel(b.termsDays)} · Due {day.format(new Date(b.dueDate))}
                </p>
              </div>
              {b.status === "PAID" ? (
                <span className="text-green-700">Paid</span>
              ) : (
                <>
                  <span className={b.dueDate < today ? "text-red-700" : "text-amber-700"}>
                    {b.dueDate < today ? "Open · overdue" : "Open"}
                  </span>
                  <PayBillButton billId={b.id} />
                </>
              )}
            </li>
          ))}
        </ul>
      </section>
    </Portal>
  );
}
