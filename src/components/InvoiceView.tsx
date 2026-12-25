import Link from "next/link";
import { formatMoney } from "@/lib/money";

/* The POS's full-width invoice view: customer, items, totals and a bar of actions. */

type Line = {
  id: string;
  modelNumber: string;
  description: string;
  quantity: number;
  unitPriceCents: number;
  discountCents: number;
  /** A warning under the description. */
  hint?: string;
};

export function InvoiceCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card mb-4 p-4 [overflow-wrap:anywhere]">
      <h2 className="mb-3 text-sm font-semibold text-zinc-700">{title}</h2>
      {children}
    </section>
  );
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-zinc-500">
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

export function InvoiceView({
  title,
  back,
  customer,
  note,
  lines,
  totals,
  totalCents,
  actions,
  children,
}: {
  title: string;
  back: string;
  customer: React.ReactNode;
  note?: string;
  lines: Line[];
  totals: { label: string; value: string }[];
  totalCents: number;
  /** The buttons in the bottom bar, before Close. */
  actions: React.ReactNode;
  /** Cards after the totals. */
  children?: React.ReactNode;
}) {
  const discount = (l: Line) => `− ${formatMoney(l.discountCents)}`;
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--background)]">
      <div className="w-full flex-1 overflow-x-hidden overflow-y-auto p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h1 className="min-w-0 text-xl font-semibold [overflow-wrap:anywhere]">{title}</h1>
          <Link href={back} className="btn-ghost shrink-0 text-sm">
            ← Back
          </Link>
        </div>

        <InvoiceCard title="Customer">{customer}</InvoiceCard>

        {note && <p className="mb-3 whitespace-pre-line break-words rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{note}</p>}

        <InvoiceCard title="Items">
          <table data-no-stack className="w-full table-fixed text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-zinc-400">
              <tr>
                <th className="hidden w-28 py-1.5 md:table-cell lg:w-48">Model #</th>
                <th className="py-1.5">Description</th>
                <th className="w-10 py-1.5 text-right sm:w-16">Qty</th>
                <th className="w-20 py-1.5 text-right sm:w-28">Price</th>
                <th className="hidden w-28 py-1.5 text-right md:table-cell lg:w-36">Discount</th>
                <th className="w-20 py-1.5 text-right sm:w-28">Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className="border-t border-zinc-100 align-top">
                  <td className="hidden break-words py-2 pr-2 md:table-cell">{l.modelNumber}</td>
                  <td className="break-words py-2 pr-2">
                    {l.description}
                    <span className="block text-xs text-zinc-400 md:hidden">{l.modelNumber}</span>
                    {l.discountCents > 0 && <span className="block text-xs text-zinc-500 md:hidden">Discount {discount(l)}</span>}
                    {l.hint && <span className="block text-xs text-zinc-500">{l.hint}</span>}
                  </td>
                  <td className="py-2 text-right">{l.quantity}</td>
                  <td className="py-2 text-right tabular-nums">{formatMoney(l.unitPriceCents)}</td>
                  <td className="hidden py-2 text-right tabular-nums md:table-cell">{l.discountCents > 0 ? discount(l) : "—"}</td>
                  <td className="py-2 text-right font-medium tabular-nums">
                    {formatMoney(l.quantity * l.unitPriceCents - l.discountCents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </InvoiceCard>

        <InvoiceCard title="Shipping & tax">
          <div className="space-y-1 text-sm">
            {totals.map((t) => (
              <TotalRow key={t.label} {...t} />
            ))}
            <div className="flex items-center justify-between border-t border-zinc-200 pt-1.5 font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{formatMoney(totalCents)}</span>
            </div>
          </div>
        </InvoiceCard>

        {children}
      </div>

      <div className="border-t border-zinc-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-wrap items-center gap-2 px-1">
          {actions}
          <Link href={back} className="btn-primary ml-auto">
            Close
          </Link>
        </div>
      </div>
    </div>
  );
}
