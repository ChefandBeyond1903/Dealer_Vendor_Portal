import Link from "next/link";
import { PrintButton } from "@/components/InvoiceActions";
import { formatMoney } from "@/lib/money";

/* A narrow receipt for a roll printer. Only the receipt itself prints. */

export function Receipt({
  seller,
  title,
  date,
  customer,
  lines,
  totals,
  payments,
  balance,
  back,
  pdf,
}: {
  seller: string[];
  title: string;
  date: string;
  customer: string;
  lines: { id: string; modelNumber: string; description: string; quantity: number; unitPriceCents: number; netCents: number }[];
  totals: [string, number][];
  payments?: { id: string; method: string; amountCents: number }[];
  /** What's still owed; left out when the receipt doesn't track payment. */
  balance?: number;
  back: string;
  pdf: string;
}) {
  const row = (label: string, value: string, strong = false) => (
    <div key={label} className={`flex justify-between gap-2 ${strong ? "text-sm font-bold" : ""}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
  return (
    <main className="w-full p-4 print:p-0">
      <div className="mx-auto max-w-[80mm] rounded-md border border-zinc-200 bg-white p-3 font-mono text-xs print:border-0 print:p-0">
        <div className="text-center">
          {seller.filter(Boolean).map((s, i) => (
            <p key={i} className={i ? "" : "text-sm font-bold"}>
              {s}
            </p>
          ))}
        </div>
        <hr className="my-2 border-dashed" />
        <p className="font-bold">{title}</p>
        <p>{date}</p>
        <p>{customer}</p>
        <hr className="my-2 border-dashed" />
        {lines.map((l) => (
          <div key={l.id} className="mb-1 break-words">
            <p>
              {l.modelNumber} {l.description}
            </p>
            {row(`${l.quantity} x ${formatMoney(l.unitPriceCents)}`, formatMoney(l.netCents))}
          </div>
        ))}
        <hr className="my-2 border-dashed" />
        {totals.map(([label, cents], i) => row(label, formatMoney(cents), i === totals.length - 1))}
        {payments?.map((p) => (
          <div key={p.id} className="flex justify-between">
            <span>Paid ({p.method})</span>
            <span>{formatMoney(p.amountCents)}</span>
          </div>
        ))}
        {balance !== undefined && row(balance > 0 ? "BALANCE DUE" : "PAID IN FULL", formatMoney(Math.max(0, balance)), true)}
        <p className="mt-3 text-center">Thank you for your business!</p>
      </div>
      <div className="mx-auto mt-4 flex max-w-[80mm] flex-wrap gap-2 print:hidden">
        <PrintButton />
        <a href={pdf} className="btn-secondary">
          Full page PDF
        </a>
        <Link href={back} className="btn-ghost ml-auto">
          Back
        </Link>
      </div>
    </main>
  );
}
