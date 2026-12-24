"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge } from "@/components/Badge";
import { FilterChips, ListHeader, SearchBox } from "@/components/ListToolbar";
import { Pager } from "@/components/Pager";
import { SortTh } from "@/components/SortTh";
import { EmptyRow } from "@/components/TableState";
import { formatMoney } from "@/lib/money";
import { matchesSearch } from "@/lib/search";
import { usePaged } from "@/lib/usePaged";
import { useSort } from "@/lib/useSort";

/* The POS's purchase order list, for a dealer's orders and a vendor's sales orders. */

export type OrderRow = {
  id: string;
  href: string;
  number: number;
  /** The vendor for a dealer, the dealer for a vendor. */
  party: string;
  /** The dealer's PO number, on the vendor's list. */
  theirNumber?: number;
  search: string;
  items: number;
  received: number;
  costCents: number;
  status: "DRAFT" | "SENT" | "SHIPPED" | "CANCELLED";
  label: string;
  /** Calendar day, YYYY-MM-DD. */
  created: string;
};

type Key = "number" | "party" | "items" | "cost" | "status" | "created";

const TONE = { DRAFT: "zinc", SENT: "amber", SHIPPED: "green", CANCELLED: "red" } as const;
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export function OrderTable({
  title,
  partyLabel,
  rows,
  children,
}: {
  title: string;
  partyLabel: string;
  rows: OrderRow[];
  /** The "new order" buttons. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const vendorSide = rows.some((r) => r.theirNumber !== undefined);
  const [term, setTerm] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("ALL");
  const matching = rows.filter(
    (r) => (filter === "ALL" || r.status === filter) && (!query.trim() || matchesSearch(query.trim(), [String(r.number), r.party, r.search])),
  );
  const { sorted, sortKey, sortDir, sortBy } = useSort<OrderRow, Key>(matching, (r, key) => (key === "cost" ? r.costCents : r[key]));
  const pg = usePaged(sorted);
  const head = (key: Key, text: string, right = false) => (
    <SortTh sortKey={key} activeKey={sortKey} dir={sortDir} onSort={sortBy} align={right ? "right" : "left"} className={`px-4 py-2.5 ${right ? "text-right" : ""}`}>
      {text}
    </SortTh>
  );
  const filters = [
    { key: "ALL", label: "All" },
    ...(vendorSide ? [] : [{ key: "DRAFT", label: "Draft" }]),
    { key: "SENT", label: "Waiting to ship" },
    { key: "SHIPPED", label: "Shipped" },
    { key: "CANCELLED", label: "Cancelled" },
  ];

  return (
    <div className="w-full">
      <ListHeader title={title}>
        {children}
        <SearchBox mode="submit" value={term} onChange={setTerm} onSubmit={setQuery} placeholder="Search number, name or model #…" />
        <div className="ml-auto">
          <FilterChips options={filters} value={filter} onChange={setFilter} />
        </div>
      </ListHeader>
      <Pager {...pg} className="mb-2 justify-end" />
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              {head("number", vendorSide ? "SO #" : "PO #")}
              {head("party", partyLabel)}
              {vendorSide && <th className="px-4 py-2.5">Their PO</th>}
              {head("items", "Items", true)}
              <th className="px-4 py-2.5 text-right">Received</th>
              {head("cost", "Cost", true)}
              {head("status", "Status")}
              {head("created", "Created")}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {pg.total === 0 ? (
              <EmptyRow colSpan={8}>No orders.</EmptyRow>
            ) : (
              pg.pageItems.map((r) => (
                <tr key={r.id} onClick={() => router.push(r.href)} className="cursor-pointer hover:bg-zinc-50">
                  <td className="px-4 py-2.5 font-medium">
                    <Link href={r.href}>
                      {vendorSide ? "SO" : "PO"} {r.number}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">{r.party}</td>
                  {vendorSide && <td className="px-4 py-2.5 text-zinc-500">PO {r.theirNumber}</td>}
                  <td className="px-4 py-2.5 text-right">{r.items}</td>
                  <td className="px-4 py-2.5 text-right">{r.received}</td>
                  <td className="px-4 py-2.5 text-right font-medium tabular-nums">{formatMoney(r.costCents)}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={TONE[r.status]}>{r.label}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-zinc-500">{day.format(new Date(r.created))}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
