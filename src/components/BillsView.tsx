"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AddExpenseForm, AddRebateForm, RemoveButton, type BillData, type ExpenseData, type RecurringData } from "@/components/BillForms";
import { DateRangePicker } from "@/components/DateRangePicker";
import { FilterChips, ListHeader } from "@/components/ListToolbar";
import { Pager } from "@/components/Pager";
import { SortTh } from "@/components/SortTh";
import { EmptyRow } from "@/components/TableState";
import { FREQUENCIES } from "@/lib/billMath";
import { resolvePreset, toDateInputValue, type DateRange } from "@/lib/dateRange";
import { formatMoney } from "@/lib/money";
import { termsLabel } from "@/lib/terms";
import { usePaged } from "@/lib/usePaged";
import { useSort } from "@/lib/useSort";

/* The POS's Bills page: vendor bills and operating expenses in one list, then expenses and rebates. */

export type RebateData = { id: string; source: string; vendor: string; amountCents: number; receivedDate: string; memo: string };

type Row = {
  id: string;
  href: string;
  expense: boolean;
  billNumber: string;
  vendor: string;
  po: number | null;
  billDate: string;
  terms: string;
  due: string;
  amount: number;
  method: string;
  paid: boolean;
  search: string;
};

type Key = "billNumber" | "vendor" | "po" | "billDate" | "terms" | "due" | "amount" | "method" | "status";

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const show = (d: string) => (d ? day.format(new Date(d)) : "—");
const daysTo = (due: string, today: string) => Math.round((Date.parse(due) - Date.parse(today)) / 86_400_000);
const badge = (paid: boolean, overdue: boolean) =>
  `rounded-full px-2 py-0.5 text-xs font-medium ${paid ? "bg-green-100 text-green-700" : overdue ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`;

export function BillsView({
  bills,
  expenses,
  recurring,
  rebates,
  vendors,
  today,
}: {
  bills: BillData[];
  expenses: ExpenseData[];
  recurring: RecurringData[];
  rebates: RebateData[];
  vendors: string[];
  today: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("OPEN");
  const [range, setRange] = useState<DateRange | null>(() => resolvePreset("this_month", new Date(`${today}T12:00:00`)));
  const inRange = (d: string) => !range || (d >= toDateInputValue(range.from) && d <= toDateInputValue(range.to));

  const all: Row[] = [
    ...bills.map((b) => ({
      id: b.id,
      href: `/dealer/bills?open=${b.id}`,
      expense: false,
      billNumber: b.billNumber,
      vendor: b.vendorName,
      po: b.poNumber,
      billDate: b.billDate,
      terms: termsLabel(b.termsDays),
      due: b.dueDate,
      amount: b.amountCents,
      method: b.paymentMethod,
      paid: b.status === "PAID",
      search: [b.billNumber, b.vendorName, `PO ${b.poNumber}`, b.memo, formatMoney(b.amountCents), ...b.lines.map((l) => `${l.modelNumber} ${l.description}`)].join(" "),
    })),
    // A bill's own fees are already inside its total.
    ...expenses
      .filter((e) => !e.billId)
      .map((e) => ({
        id: e.id,
        href: `/dealer/bills?expense=${e.id}`,
        expense: true,
        billNumber: "",
        vendor: e.payee || e.category,
        po: null,
        billDate: e.expenseDate,
        terms: "",
        due: e.expenseDate,
        amount: e.amountCents,
        method: e.paymentMethod,
        paid: e.status === "PAID",
        search: [e.category, e.payee, e.memo, formatMoney(e.amountCents)].join(" "),
      })),
  ];
  const overdue = (r: Row) => !r.paid && !!r.due && r.due < today;
  const needle = q.trim().toLowerCase();
  const rows = all.filter(
    (r) =>
      inRange(r.billDate) &&
      (!needle || r.search.toLowerCase().includes(needle)) &&
      (filter === "ALL" || (filter === "PAID" ? r.paid : filter === "OPEN" ? !r.paid : !r.expense && overdue(r))),
  );
  const open = rows.filter((r) => !r.paid);
  const { sorted, sortKey, sortDir, sortBy } = useSort<Row, Key>(
    rows,
    (r, key) => (key === "status" ? Number(r.paid) : key === "amount" ? r.amount : r[key] || null),
    // Unpaid first, soonest due first.
    (a, b) => Number(a.paid) - Number(b.paid) || a.due.localeCompare(b.due),
  );
  const pg = usePaged(sorted);

  const shownExpenses = expenses.filter((e) => inRange(e.expenseDate));
  const categories = [...new Set(shownExpenses.map((e) => e.category))].sort((a, b) => a.localeCompare(b));
  const shownRebates = rebates.filter((r) => inRange(r.receivedDate));
  const sum = (list: { amountCents: number }[]) => list.reduce((s, x) => s + x.amountCents, 0);

  const head = (key: Key, label: string, right = false) => (
    <SortTh sortKey={key} activeKey={sortKey} dir={sortDir} onSort={sortBy} align={right ? "right" : "left"} className={`px-4 py-2.5 ${right ? "text-right" : ""}`}>
      {label}
    </SortTh>
  );
  const th = "bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500";

  return (
    <div className="w-full">
      <ListHeader title="Bills">
        <span className="text-sm text-zinc-400">
          {open.length} open · {formatMoney(open.reduce((s, r) => s + r.amount, 0))} payable
        </span>
        <input className="input max-w-md" placeholder="Search bill #, vendor, PO, item, memo, amount…" aria-label="Search bills" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <FilterChips
            options={[
              { key: "ALL", label: "All" },
              { key: "OPEN", label: "Open" },
              { key: "OVERDUE", label: "Overdue" },
              { key: "PAID", label: "Paid" },
            ]}
            value={filter}
            onChange={setFilter}
          />
          <DateRangePicker defaultPreset="this_month" allowAll onChange={(r) => setRange(r)} onClear={() => setRange(null)} />
        </div>
      </ListHeader>
      <p className="mb-3 text-xs text-zinc-400">
        {rows.length} shown · Bills are created when a vendor ships your purchase order; recurring bills show here as open shortly before they&rsquo;re due.
      </p>
      <Pager {...pg} className="mb-2 justify-end" />

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead className={th}>
            <tr>
              {head("billNumber", "Bill #")}
              {head("vendor", "Vendor")}
              {head("po", "PO")}
              {head("billDate", "Bill date")}
              {head("terms", "Terms")}
              {head("due", "Due")}
              {head("amount", "Amount", true)}
              {head("method", "Payment type")}
              {head("status", "Status")}
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {pg.total === 0 ? (
              <EmptyRow colSpan={10}>No bills{filter === "ALL" ? "" : ` (${filter.toLowerCase()})`}.</EmptyRow>
            ) : (
              pg.pageItems.map((r) => {
                const late = overdue(r);
                const d = daysTo(r.due, today);
                return (
                  <tr key={r.id} onClick={() => router.push(r.href, { scroll: false })} className="cursor-pointer hover:bg-zinc-50">
                    <td className="px-4 py-2.5 font-medium">{r.billNumber || "—"}</td>
                    <td className="px-4 py-2.5">
                      {r.vendor}
                      {r.expense && <span className="ml-1.5 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">Expense</span>}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-zinc-500">{r.po ?? "—"}</td>
                    <td className="px-4 py-2.5 text-zinc-500">{show(r.billDate)}</td>
                    <td className="px-4 py-2.5 text-zinc-500">{r.terms || "—"}</td>
                    <td className={`px-4 py-2.5 ${late ? "font-medium text-red-600" : "text-zinc-500"}`}>
                      {show(r.due)}
                      {!r.paid && !r.expense && <span className="ml-1 text-xs">({d < 0 ? `${-d}d late` : d === 0 ? "today" : `${d}d`})</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums">{formatMoney(r.amount)}</td>
                    <td className="px-4 py-2.5 text-zinc-500">{r.method || "—"}</td>
                    <td className="px-4 py-2.5">
                      <span className={badge(r.paid, late)}>{r.paid ? "Paid" : late ? "Overdue" : "Open"}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Link href={r.href} scroll={false} onClick={(e) => e.stopPropagation()} className="btn-ghost text-xs text-indigo-600">
                        Edit
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <section className="mt-8 space-y-3">
        <h2 className="text-lg font-semibold">
          Operating expenses <span className="text-sm font-normal text-zinc-400">{formatMoney(sum(shownExpenses))}</span>
        </h2>
        <AddExpenseForm today={today} />
        {categories.length === 0 && <p className="text-sm text-zinc-500">No expenses in this period.</p>}
        {categories.map((category) => {
          const items = shownExpenses.filter((e) => e.category === category);
          return (
            <details key={category} className="card">
              <summary className="flex cursor-pointer justify-between px-4 py-2.5 text-sm font-medium">
                <span>
                  {category} <span className="text-zinc-400">({items.length})</span>
                </span>
                <span>{formatMoney(sum(items))}</span>
              </summary>
              <ul className="divide-y divide-zinc-100 border-t border-zinc-100 text-sm">
                {items.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
                    <span className="text-zinc-500">{show(e.expenseDate)}</span>
                    <span className="min-w-0 flex-1 basis-40 break-words">
                      {e.payee || "—"}
                      {e.memo && <span className="text-zinc-400"> · {e.memo}</span>}
                    </span>
                    <span className="text-zinc-500">{e.paymentMethod}</span>
                    <span className="font-medium tabular-nums">{formatMoney(e.amountCents)}</span>
                    <span className={badge(e.status === "PAID", false)}>{e.status === "PAID" ? "Paid" : "Unpaid"}</span>
                    <Link href={`/dealer/bills?expense=${e.id}`} scroll={false} className="btn-ghost text-xs text-indigo-600">
                      Edit
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </section>

      <section className="mt-8 space-y-3">
        <h3 className="font-semibold">Recurring expenses</h3>
        <AddExpenseForm recurring today={today} />
        {recurring.length > 0 && (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={th}>
                <tr>
                  <th className="px-4 py-2">Category</th>
                  <th className="px-4 py-2">Payee</th>
                  <th className="px-4 py-2">Repeats</th>
                  <th className="px-4 py-2">Payment</th>
                  <th className="px-4 py-2">Next</th>
                  <th className="px-4 py-2 text-right">Amount</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {recurring.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2">{r.category}</td>
                    <td className="px-4 py-2">{r.payee || "—"}</td>
                    <td className="px-4 py-2">{FREQUENCIES[r.frequency]}</td>
                    <td className="px-4 py-2">{r.paymentMethod}</td>
                    <td className="px-4 py-2">{show(r.nextDate)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatMoney(r.amountCents)}</td>
                    <td className="px-4 py-2 text-right">
                      <Link href={`/dealer/bills?recurring=${r.id}`} scroll={false} className="btn-ghost text-xs text-indigo-600">
                        Edit
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-8 space-y-3">
        <h3 className="font-semibold">
          Rebates received <span className="text-sm font-normal text-zinc-400">{formatMoney(sum(shownRebates))}</span>
        </h3>
        <AddRebateForm vendors={vendors} today={today} />
        {shownRebates.length > 0 && (
          <ul className="card divide-y divide-zinc-100 text-sm">
            {shownRebates.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
                <span className="text-zinc-500">{show(r.receivedDate)}</span>
                <span className="min-w-0 flex-1 basis-40 break-words">
                  {r.vendor}
                  <span className="text-zinc-400">
                    {r.source === "GROUP" && " · buying group"}
                    {r.memo && ` · ${r.memo}`}
                  </span>
                </span>
                <span className="font-medium tabular-nums">{formatMoney(r.amountCents)}</span>
                <RemoveButton kind="rebate" id={r.id} text="Delete" ask="Delete this rebate?" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
