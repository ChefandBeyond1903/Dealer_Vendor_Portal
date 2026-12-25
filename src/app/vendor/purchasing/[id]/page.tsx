import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelPurchase } from "@/app/purchasing";
import { PrintButton } from "@/components/InvoiceActions";
import { Portal } from "@/components/Portal";
import { PayForm, ReceiveForm } from "@/components/PurchaseForms";
import { purchaseTotal, showDay } from "@/components/PurchaseTable";
import { getCompanyProfile, getPurchase, requireCompanyType } from "@/lib/dal";
import { formatMoney } from "@/lib/money";
import { storeDetails } from "@/lib/store";
import { businessDay } from "@/lib/terms";

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireCompanyType("VENDOR", "purchasing");
  const order = await getPurchase(viewer, (await params).id);
  if (!order) notFound();
  const from = storeDetails(await getCompanyProfile(viewer), order.warehouse);
  const place = [from.city, [from.state, from.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href="/vendor/purchasing" className="mr-auto text-sm text-indigo-600 underline">
          ← Purchase orders
        </Link>
        <PrintButton />
      </div>
      <section className="card space-y-4 p-4 text-sm">
        <div className="flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-semibold">{from.name}</p>
            {[from.address, place, from.phone, from.email].filter(Boolean).map((v) => (
              <p key={v} className="text-zinc-500">
                {v}
              </p>
            ))}
          </div>
          <div className="text-right">
            <h1 className="text-xl font-semibold">Purchase order {order.number}</h1>
            <p className="text-zinc-500">{showDay(order.createdAt)} · by {order.createdBy}</p>
            <p className="text-zinc-500">Expected {showDay(order.expectedDate)}</p>
            <p className="font-medium">
              {order.status === "OPEN" ? "Open" : order.status === "CANCELLED" ? "Cancelled" : "Received"}
            </p>
          </div>
        </div>
        <p>
          <span className="text-zinc-400">Supplier </span>
          <span className="font-medium">{order.supplier}</span>
          {order.supplierEmail && <span className="text-zinc-400"> · {order.supplierEmail}</span>}
        </p>
        <table className="w-full text-left">
          <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              {["Model #", "Description", "Qty", "Cost", "Amount"].map((h) => (
                <th key={h} className="px-2 py-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {order.lines.map((l) => (
              <tr key={l.id}>
                <td className="px-2 py-2 font-medium">{l.modelNumber}</td>
                <td className="px-2 py-2">{l.description}</td>
                <td className="px-2 py-2">{l.quantity}</td>
                <td className="px-2 py-2">{formatMoney(l.unitCostCents)}</td>
                <td className="px-2 py-2">{formatMoney(l.quantity * l.unitCostCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="text-right">
          <p>Shipping {formatMoney(order.shippingCents)}</p>
          <p className="text-base font-semibold">Total {formatMoney(purchaseTotal(order))}</p>
        </div>
        {order.note && <p className="whitespace-pre-wrap text-zinc-600">{order.note}</p>}
      </section>
      {order.status === "OPEN" && (
        <section className="card space-y-3 p-4 print:hidden">
          <h2 className="font-semibold">Receive into {order.warehouse.name}</h2>
          <ReceiveForm purchaseId={order.id} today={businessDay()} />
          <form action={cancelPurchase}>
            <input type="hidden" name="purchaseId" value={order.id} />
            <button className="btn-ghost text-red-500">Cancel purchase order</button>
          </form>
        </section>
      )}
      {order.status === "RECEIVED" && (
        <section className="card space-y-3 p-4 text-sm print:hidden">
          <h2 className="font-semibold">Bill</h2>
          <p className="text-zinc-500">
            {order.billNumber && `Supplier invoice ${order.billNumber} · `}
            {showDay(order.billDate)} · due {showDay(order.dueDate)}
          </p>
          {order.paidOn && (
            <p className="font-semibold text-green-700">
              PAID {showDay(order.paidOn)} by {order.paymentMethod}
            </p>
          )}
          <PayForm key={order.paidOn} purchaseId={order.id} today={businessDay()} paid={!!order.paidOn} />
        </section>
      )}
    </Portal>
  );
}
