"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/Badge";
import { DateRangePicker } from "@/components/DateRangePicker";
import { FilterChips, FilterToggle, ListHeader, SearchBox } from "@/components/ListToolbar";
import { Pager } from "@/components/Pager";
import { SortTh } from "@/components/SortTh";
import { EmptyRow } from "@/components/TableState";
import { toDateInputValue, type DateRange } from "@/lib/dateRange";
import { documentPath } from "@/lib/documents";
import { formatMoney } from "@/lib/money";
import { usePaged } from "@/lib/usePaged";
import { useSort } from "@/lib/useSort";

/* The POS's Invoices and Quotes lists. */

export type Row = {
  id: string;
  number: number;
  /** Calendar days, YYYY-MM-DD. */
  date: string;
  due: string;
  customer: string;
  /** Everything the search box looks through. */
  search: string;
  totalCents: number;
  paidCents: number;
  converted: boolean;
  /** A vendor's own invoice number, shown in place of #number. */
  label?: string;
};

type Key = "number" | "date" | "customer" | "status" | "due" | "total";

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const show = (d: string) => (d ? day.format(new Date(d)) : "—");

export function DocumentTable({
  kind,
  rows,
  today,
  vendor,
}: {
  kind: "QUOTE" | "INVOICE";
  rows: Row[];
  today: string;
  vendor?: boolean;
}) {
  const isQuote = kind === "QUOTE";
  const router = useRouter();
  const filters = isQuote
    ? [
        { key: "OPEN", label: "Open" },
        { key: "DONE", label: "Converted" },
        { key: "ALL", label: "All" },
      ]
    : [
        { key: "OPEN", label: "Open" },
        { key: "DONE", label: "Paid" },
        { key: "ALL", label: "All" },
      ];
  const [term, setTerm] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("OPEN");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [range, setRange] = useState<DateRange | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const open = (id: string) => (vendor ? `/vendor/invoices/${id}` : documentPath(kind, id));
  const newHref = vendor ? "/vendor/orders" : `${isQuote ? "/dealer/quotes" : "/dealer/invoices"}/new`;

  const done = (r: Row) => (isQuote ? r.converted : r.paidCents >= r.totalCents);
  const overdue = (r: Row) => !isQuote && !done(r) && !!r.due && r.due < today;
  const needle = query.trim().toLowerCase();
  // A search looks through everything, whatever the chips say.
  const matching = rows.filter((r) =>
    needle
      ? `${r.label ?? r.number} ${r.search}`.toLowerCase().includes(needle)
      : (filter === "ALL" || (filter === "DONE") === done(r)) &&
        (!overdueOnly || overdue(r)) &&
        (!range || (r.date >= toDateInputValue(range.from) && r.date <= toDateInputValue(range.to))),
  );
  const { sorted, sortKey, sortDir, sortBy } = useSort<Row, Key>(matching, (r, key) => {
    if (key === "total") return r.totalCents;
    if (key === "status") return r.totalCents - r.paidCents;
    if (key === "number") return r.label ?? r.number;
    return r[key] || null;
  });
  const pg = usePaged(sorted);
  const cols = isQuote ? 5 : 7;
  const pageIds = pg.pageItems.map((r) => r.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const toggle = (ids: string[], on: boolean) =>
    setSelected((now) => {
      const next = new Set(now);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const head = (key: Key, label: string, right = false) => (
    <SortTh sortKey={key} activeKey={sortKey} dir={sortDir} onSort={sortBy} align={right ? "right" : "left"} className={`px-4 py-2.5 ${right ? "text-right" : ""}`}>
      {label}
    </SortTh>
  );

  return (
    <div className="w-full">
      <ListHeader title={isQuote ? "Quotes" : "Invoices"}>
        <Link href={newHref} className={isQuote ? "btn-secondary" : "btn-primary"}>
          {isQuote ? "Build a quote" : "+ Create invoice"}
        </Link>
        <SearchBox
          mode="submit"
          value={term}
          onChange={setTerm}
          onSubmit={setQuery}
          placeholder={isQuote ? "Search quote # or customer…" : "Search invoice #, or customer name, company, phone, email…"}
        />
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <FilterChips options={filters} value={filter} onChange={setFilter} />
          {!isQuote && (
            <>
              <FilterToggle active={overdueOnly} onClick={() => setOverdueOnly((v) => !v)} tone="warn" title="Only invoices past their due date">
                Overdue
              </FilterToggle>
              <DateRangePicker defaultPreset="all" allowAll onChange={(r) => setRange(r)} onClear={() => setRange(null)} />
              {selected.size > 0 && (
                <>
                  <a href={`/api/invoices/print?ids=${[...selected].join(",")}`} target="_blank" className="btn-primary text-xs">
                    Print selected ({selected.size})
                  </a>
                  <button type="button" onClick={() => setSelected(new Set())} className="btn-ghost text-xs">
                    Clear selection
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </ListHeader>

      {needle && (
        <p className="mb-2 text-sm text-zinc-500">
          {pg.total} result{pg.total === 1 ? "" : "s"} for &ldquo;{query}&rdquo;
        </p>
      )}
      <Pager {...pg} className="mb-2 justify-end" />

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              {!isQuote && (
                <th className="w-8 px-4 py-2.5">
                  <input type="checkbox" checked={allPageSelected} onChange={() => toggle(pageIds, !allPageSelected)} aria-label="Select all invoices on this page" />
                </th>
              )}
              {head("number", "#")}
              {head("date", "Date")}
              {head("customer", "Customer")}
              {head("status", "Status")}
              {!isQuote && head("due", "Due")}
              {head("total", "Total", true)}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {pg.total === 0 ? (
              <EmptyRow colSpan={cols}>{isQuote ? "No quotes." : overdueOnly ? "No overdue invoices." : "No invoices."}</EmptyRow>
            ) : (
              pg.pageItems.map((r) => (
                <tr key={r.id} onClick={() => router.push(open(r.id))} className="cursor-pointer hover:bg-zinc-50">
                  {!isQuote && (
                    <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={selected.has(r.id)} onChange={(e) => toggle([r.id], e.target.checked)} aria-label={`Select invoice ${r.label ?? r.number}`} />
                    </td>
                  )}
                  <td className="px-4 py-2.5 font-medium">
                    <Link href={open(r.id)}>{r.label ?? (isQuote ? `Q-${r.number}` : `#${r.number}`)}</Link>
                  </td>
                  <td className="px-4 py-2.5 text-zinc-500">{show(r.date)}</td>
                  <td className="px-4 py-2.5 text-zinc-600">{r.customer}</td>
                  <td className="px-4 py-2.5">
                    {isQuote ? (
                      <Badge tone={r.converted ? "green" : "amber"}>{r.converted ? "Converted" : "Open"}</Badge>
                    ) : done(r) ? (
                      <Badge tone="green">Paid</Badge>
                    ) : (
                      <Badge tone="amber">Owes {formatMoney(r.totalCents - r.paidCents)}</Badge>
                    )}
                    {overdue(r) && (
                      <Badge tone="red" className="ml-1.5">
                        Overdue
                      </Badge>
                    )}
                  </td>
                  {!isQuote && (
                    <td className={`whitespace-nowrap px-4 py-2.5 ${overdue(r) ? "font-medium text-red-600" : "text-zinc-500"}`}>{show(r.due)}</td>
                  )}
                  <td className="px-4 py-2.5 text-right font-medium tabular-nums">{formatMoney(r.totalCents)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
