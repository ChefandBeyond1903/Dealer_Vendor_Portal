"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ListHeader } from "@/components/ListToolbar";
import { Pager } from "@/components/Pager";
import { SortTh } from "@/components/SortTh";
import { EmptyRow } from "@/components/TableState";
import { formatMoney } from "@/lib/money";
import { matchesSearch } from "@/lib/search";
import { termsLabel } from "@/lib/terms";
import { usePaged } from "@/lib/usePaged";
import { useSort } from "@/lib/useSort";

export type VendorInvoiceRow = {
  orderId: string;
  invoiceNumber: string;
  dealer: string;
  salesOrder: number;
  po: number;
  date: string;
  termsDays: number;
  due: string;
  totalCents: number;
};

type Key = "invoiceNumber" | "dealer" | "salesOrder" | "date" | "due" | "totalCents";

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const show = (d: string) => (d ? day.format(new Date(d)) : "—");

export function VendorInvoiceTable({ rows }: { rows: VendorInvoiceRow[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const matching = rows.filter(
    (r) => !q.trim() || matchesSearch(q.trim(), [r.invoiceNumber, r.dealer, `SO ${r.salesOrder}`, `PO ${r.po}`]),
  );
  const { sorted, sortKey, sortDir, sortBy } = useSort<VendorInvoiceRow, Key>(matching, (r, key) => r[key]);
  const pg = usePaged(sorted);
  const head = (key: Key, text: string, right = false) => (
    <SortTh sortKey={key} activeKey={sortKey} dir={sortDir} onSort={sortBy} align={right ? "right" : "left"} className={`px-4 py-2.5 ${right ? "text-right" : ""}`}>
      {text}
    </SortTh>
  );
  return (
    <div className="w-full">
      <ListHeader title="Invoices">
        <input className="input max-w-md" placeholder="Search invoice #, dealer, SO, PO…" aria-label="Search invoices" value={q} onChange={(e) => setQ(e.target.value)} />
      </ListHeader>
      <p className="mb-3 text-xs text-zinc-400">An invoice is made when you ship a sales order.</p>
      <Pager {...pg} className="mb-2 justify-end" />
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              {head("invoiceNumber", "Invoice #")}
              {head("dealer", "Dealer")}
              {head("salesOrder", "Sales order")}
              {head("date", "Date")}
              <th className="px-4 py-2.5">Terms</th>
              {head("due", "Due")}
              {head("totalCents", "Total", true)}
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {pg.total === 0 ? (
              <EmptyRow colSpan={8}>No invoices yet.</EmptyRow>
            ) : (
              pg.pageItems.map((r) => (
                <tr key={r.orderId} onClick={() => router.push(`/vendor/invoices/${r.orderId}`)} className="cursor-pointer hover:bg-zinc-50">
                  <td className="px-4 py-2.5 font-medium">
                    <Link href={`/vendor/invoices/${r.orderId}`}>{r.invoiceNumber}</Link>
                  </td>
                  <td className="px-4 py-2.5">{r.dealer}</td>
                  <td className="px-4 py-2.5 text-zinc-500">
                    SO {r.salesOrder} · PO {r.po}
                  </td>
                  <td className="px-4 py-2.5 text-zinc-500">{show(r.date)}</td>
                  <td className="px-4 py-2.5 text-zinc-500">{termsLabel(r.termsDays)}</td>
                  <td className="px-4 py-2.5 text-zinc-500">{show(r.due)}</td>
                  <td className="px-4 py-2.5 text-right font-medium tabular-nums">{formatMoney(r.totalCents)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                    <Link href={`/vendor/invoices/${r.orderId}`} className="btn-ghost text-xs text-indigo-600">
                      View
                    </Link>
                    <a href={`/api/orders/${r.orderId}/invoice`} className="btn-ghost text-xs text-indigo-600">
                      PDF
                    </a>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
