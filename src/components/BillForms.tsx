"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { deleteBill, removeEntry, saveBill, saveExpense, saveRebate, saveRecurring, type BookState } from "@/app/bills";
import { PaidStamp } from "@/components/PaidStamp";
import { BILL_METHODS, billTotal, earlyPayDiscountCents, EXPENSE_CATEGORIES, FREQUENCIES } from "@/lib/billMath";
import { formatMoney } from "@/lib/money";
import { businessDay, TERMS_DAYS, termsLabel } from "@/lib/terms";

/* The POS's bill pop-up and the forms for expenses, recurring bills and rebates. */

export type BillData = {
  id: string;
  billNumber: string;
  vendorName: string;
  poId: string;
  poNumber: number;
  billDate: string;
  dueDate: string;
  termsDays: number;
  memo: string;
  paymentMethod: string;
  paidOn: string;
  status: "OPEN" | "PAID";
  amountCents: number;
  vendorAmountCents: number;
  shippingCents: number;
  minOrderFeeCents: number;
  dropShipFeeCents: number;
  processingFeeBps: number;
  processingFeeCents: number;
  earlyPayDiscountBps: number;
  vendorCreditCents: number;
  lines: { id: string; modelNumber: string; description: string; quantity: number; unitCostCents: number }[];
};

export type ExpenseData = {
  id: string;
  billId: string | null;
  category: string;
  payee: string;
  amountCents: number;
  expenseDate: string;
  memo: string;
  status: string;
  paymentMethod: string;
};

export type RecurringData = Omit<ExpenseData, "expenseDate" | "billId"> & { nextDate: string; frequency: string };

const dollars = (cents: number) => (cents ? (cents / 100).toFixed(2) : "");
const toCents = (text: string) => Math.max(0, Math.round((Number(text.replace(/[$,]/g, "")) || 0) * 100));
const show = (day: string) => new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(day));

/** Sends the form without React clearing what was typed. */
function keep(action: (data: FormData) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => action(data));
  };
}

const problem = (state: BookState) =>
  state.error && (
    <p role="alert" className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">
      {state.error}
    </p>
  );

function Modal({ title, children, wide }: { title: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" className={`card max-h-[90vh] w-full overflow-y-auto p-6 ${wide ? "max-w-2xl" : "max-w-lg"}`}>
        <div className="mb-1 flex items-center justify-between gap-3">
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">{title}</h2>
          <Link href="/dealer/bills" scroll={false} aria-label="Close" className="btn-ghost px-2 py-1">
            ✕
          </Link>
        </div>
        {children}
      </div>
    </div>
  );
}

const Methods = () => (
  <datalist id="bill-methods">
    {BILL_METHODS.map((m) => (
      <option key={m} value={m} />
    ))}
  </datalist>
);

function RemoveButton({ kind, id, text, ask }: { kind: string; id: string; text: string; ask: string }) {
  return (
    <form action={removeEntry} onSubmit={(e) => confirm(ask) || e.preventDefault()}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <button className="btn-ghost text-red-500">{text}</button>
    </form>
  );
}

export function BillModal({ bill, today }: { bill: BillData; today: string }) {
  const [state, action, pending] = useActionState<BookState, FormData>(saveBill, {});
  const [v, setV] = useState({
    billNumber: bill.billNumber,
    billDate: bill.billDate,
    terms: String(bill.termsDays),
    dueDate: bill.dueDate,
    paymentMethod: bill.paymentMethod || "Check",
    paidOn: bill.paidOn || today,
    memo: bill.memo,
    shipping: dollars(bill.shippingCents),
    minOrder: dollars(bill.minOrderFeeCents),
    dropShip: dollars(bill.dropShipFeeCents),
    processing: dollars(bill.processingFeeCents),
    processingPct: bill.processingFeeBps ? String(bill.processingFeeBps / 100) : "",
    processingMode: bill.processingFeeBps ? "%" : "$",
    earlyPct: bill.earlyPayDiscountBps ? String(bill.earlyPayDiscountBps / 100) : "",
    credit: dollars(bill.vendorCreditCents),
  });
  const [lines, setLines] = useState(() =>
    Object.fromEntries(bill.lines.map((l) => [l.id, { qty: String(l.quantity), cost: (l.unitCostCents / 100).toFixed(2) }])),
  );
  const set = (patch: Partial<typeof v>) => setV((now) => ({ ...now, ...patch }));
  // New terms or a new bill date move the due date.
  const redate = (billDate: string, terms: string) =>
    set({ billDate, terms, ...(billDate ? { dueDate: businessDay(Number(terms), billDate) } : {}) });

  const items = bill.lines.reduce((sum, l) => sum + (Number(lines[l.id].qty) || 0) * toCents(lines[l.id].cost), 0);
  const fees = {
    shippingCents: toCents(v.shipping),
    minOrderFeeCents: toCents(v.minOrder),
    dropShipFeeCents: toCents(v.dropShip),
    processingFeeCents:
      v.processingMode === "%" ? Math.round((items * (Number(v.processingPct) || 0)) / 100) : toCents(v.processing),
    earlyPayDiscountBps: Math.round((Number(v.earlyPct) || 0) * 100),
    vendorCreditCents: toCents(v.credit),
  };
  const discount = earlyPayDiscountCents(items, fees.earlyPayDiscountBps, fees.vendorCreditCents);
  const feeTotal = fees.shippingCents + fees.minOrderFeeCents + fees.dropShipFeeCents + fees.processingFeeCents;
  const total = billTotal(items, fees);
  const paid = bill.status === "PAID";

  const box = (name: keyof typeof v, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label>
      <span className="label">{label}</span>
      <input name={name} value={v[name]} onChange={(e) => set({ [name]: e.target.value })} className="input" {...extra} />
    </label>
  );
  const amount = { inputMode: "decimal" as const, placeholder: "0.00" };
  const foot = (label: string, value: string) => (
    <tr>
      <td colSpan={3} className="py-1 text-right text-zinc-500">
        {label}
      </td>
      <td className="py-1 text-right tabular-nums text-zinc-500">{value}</td>
    </tr>
  );

  return (
    <Modal
      wide
      title={
        <>
          Edit bill {bill.billNumber && `#${bill.billNumber}`} · {bill.vendorName}
          {paid && <PaidStamp detail={`${bill.paymentMethod}${bill.paidOn ? ` · paid ${show(bill.paidOn)}` : ""}`} />}
        </>
      }
    >
      <p className="mb-4 text-sm text-zinc-500">
        <Link href={`/dealer/orders/${bill.poId}`} className="text-indigo-600 hover:underline">
          PO {bill.poNumber}
        </Link>
        {" · "}
        <a href={`/api/orders/${bill.poId}/invoice`} className="text-indigo-600 hover:underline">
          Vendor&apos;s invoice
        </a>
        {bill.amountCents !== bill.vendorAmountCents && ` · the vendor billed ${formatMoney(bill.vendorAmountCents)}`}
      </p>
      <form action={action} onSubmit={keep(action)} className="space-y-3 text-sm">
        <input type="hidden" name="billId" value={bill.id} />
        <input type="hidden" name="processingMode" value={v.processingMode} />
        <div className="grid gap-3 sm:grid-cols-3">
          {box("billNumber", "Bill no.")}
          <label>
            <span className="label">Vendor</span>
            <input readOnly value={bill.vendorName} className="input bg-zinc-50" />
          </label>
          {box("billDate", "Bill date", { type: "date", onChange: (e) => redate(e.target.value, v.terms) })}
          <label>
            <span className="label">Terms</span>
            <select name="terms" value={v.terms} onChange={(e) => redate(v.billDate, e.target.value)} className="input">
              {TERMS_DAYS.map((d) => (
                <option key={d} value={d}>
                  {termsLabel(d)}
                </option>
              ))}
            </select>
          </label>
          {box("dueDate", "Due date", { type: "date" })}
          {box("paymentMethod", "Payment method", { list: "bill-methods" })}
          {box("paidOn", "Paid date", { type: "date", max: today })}
        </div>
        <Methods />

        <div className="overflow-x-auto">
          <table data-no-stack className="w-full">
            <thead className="text-left text-xs uppercase tracking-wide text-zinc-400">
              <tr>
                <th className="py-1.5">Item</th>
                <th className="py-1.5 text-right">Qty</th>
                <th className="py-1.5 text-right">Unit cost</th>
                <th className="py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {bill.lines.map((l) => {
                const now = lines[l.id];
                const change = (patch: Partial<typeof now>) => setLines((all) => ({ ...all, [l.id]: { ...now, ...patch } }));
                return (
                  <tr key={l.id}>
                    <td className="py-2 pr-2">
                      {l.description}
                      <span className="ml-1 text-xs text-zinc-400">{l.modelNumber}</span>
                    </td>
                    <td className="py-2 text-right">
                      <input name={`line_${l.id}_qty`} value={now.qty} onChange={(e) => change({ qty: e.target.value })} inputMode="numeric" aria-label={`Quantity of ${l.modelNumber}`} className="input w-16 text-right" />
                    </td>
                    <td className="py-2 pl-2 text-right">
                      <input name={`line_${l.id}_cost`} value={now.cost} onChange={(e) => change({ cost: e.target.value })} inputMode="decimal" aria-label={`Unit cost of ${l.modelNumber}`} className="input w-24 text-right" />
                    </td>
                    <td className="py-2 pl-2 text-right font-medium tabular-nums">{formatMoney((Number(now.qty) || 0) * toCents(now.cost))}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              {foot("Items", formatMoney(items))}
              {feeTotal > 0 && foot("Shipping & fees", formatMoney(feeTotal))}
              {discount > 0 && foot(`Early-pay discount (${fees.earlyPayDiscountBps / 100}%)`, `-${formatMoney(discount)}`)}
              {fees.vendorCreditCents > 0 && foot("Vendor credit", `-${formatMoney(fees.vendorCreditCents)}`)}
              <tr>
                <td colSpan={3} className="py-2 text-right font-medium">
                  Total
                </td>
                <td className="py-2 text-right text-base font-bold tabular-nums">{formatMoney(total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="text-[11px] text-zinc-400">
          Once items are received, changing a quantity also changes your inventory. Unit-cost edits change the bill only.
        </p>

        <div className="grid gap-3 sm:grid-cols-3">
          {box("shipping", "Shipping cost", amount)}
          {box("minOrder", "Minimum order fee", amount)}
          {box("dropShip", "Drop ship fee", amount)}
          <div>
            <div className="flex items-center justify-between">
              <span className="label">Processing fee</span>
              <span className="mb-1 flex gap-0.5 rounded bg-zinc-100 p-0.5 text-[11px]">
                {(["$", "%"] as const).map((m) => (
                  <button key={m} type="button" onClick={() => set({ processingMode: m })} className={`rounded px-1.5 py-0.5 font-medium ${v.processingMode === m ? "bg-white shadow-sm" : "text-zinc-500"}`}>
                    {m}
                  </button>
                ))}
              </span>
            </div>
            {v.processingMode === "%" ? (
              <input name="processingPct" value={v.processingPct} onChange={(e) => set({ processingPct: e.target.value })} inputMode="decimal" placeholder="0" aria-label="Processing fee percent" className="input" />
            ) : (
              <input name="processing" value={v.processing} onChange={(e) => set({ processing: e.target.value })} aria-label="Processing fee" className="input" {...amount} />
            )}
          </div>
          {box("earlyPct", "Early-pay discount %", { inputMode: "decimal", placeholder: "0" })}
          {box("credit", "Vendor credit", amount)}
        </div>
        <p className="text-[11px] text-zinc-400">
          Shipping, minimum order, drop ship and processing fees are recorded as operating expenses. Vendor credit and the discount only reduce the bill.
        </p>
        <label className="block">
          <span className="label">Memo</span>
          <textarea name="memo" rows={2} value={v.memo} onChange={(e) => set({ memo: e.target.value })} className="input" />
        </label>
        {problem(state)}
        <div className="flex flex-wrap gap-2 pt-2">
          <button name="intent" value="save" disabled={pending} className="btn-secondary">
            Save changes
          </button>
          {paid ? (
            <button name="intent" value="reopen" disabled={pending} className="btn-secondary">
              Reopen
            </button>
          ) : (
            <button name="intent" value="paid" disabled={pending} className="btn-primary">
              Mark paid
            </button>
          )}
        </div>
      </form>
      <form action={deleteBill} onSubmit={(e) => confirm("Delete this bill? It can't be brought back. Items already in your inventory stay there.") || e.preventDefault()}>
        <input type="hidden" name="billId" value={bill.id} />
        <button className="btn-ghost mt-2 text-red-500">Delete bill</button>
      </form>
    </Modal>
  );
}

/** The boxes an expense and a recurring bill share. */
function EntryFields({ entry, dateName, date, today }: { entry?: Omit<ExpenseData, "expenseDate" | "billId">; dateName: string; date?: string; today: string }) {
  const box = (name: string, label: string, value: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label>
      <span className="label">{label}</span>
      <input name={name} defaultValue={value} className="input" {...extra} />
    </label>
  );
  return (
    <>
      {box("category", "Category", entry?.category ?? "", { list: "expense-categories" })}
      {box("payee", "Payee (optional)", entry?.payee ?? "")}
      {box("amount", "Amount", dollars(entry?.amountCents ?? 0), { inputMode: "decimal", placeholder: "0.00" })}
      {box(dateName, dateName === "nextDate" ? "Next date" : "Date", date ?? today, { type: "date" })}
      {box("memo", "Memo (optional)", entry?.memo ?? "")}
      <label>
        <span className="label">Status</span>
        <select name="status" defaultValue={entry?.status ?? (dateName === "nextDate" ? "UNPAID" : "PAID")} className="input">
          <option value="PAID">Paid</option>
          <option value="UNPAID">Unpaid</option>
        </select>
      </label>
      {box("paymentMethod", "Payment method", entry?.paymentMethod ?? "Check", { list: "bill-methods" })}
      <datalist id="expense-categories">
        {EXPENSE_CATEGORIES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <Methods />
    </>
  );
}

const Frequency = ({ value }: { value?: string }) => (
  <label>
    <span className="label">Repeats</span>
    <select name="frequency" defaultValue={value ?? "MONTHLY"} className="input">
      {Object.entries(FREQUENCIES).map(([key, label]) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </select>
  </label>
);

export function ExpenseModal({ expense, today }: { expense: ExpenseData; today: string }) {
  const [state, action, pending] = useActionState<BookState, FormData>(saveExpense, {});
  return (
    <Modal
      title={
        <>
          Edit expense
          {expense.status === "PAID" && <PaidStamp detail={expense.paymentMethod} />}
        </>
      }
    >
      {expense.billId ? (
        <p className="text-sm text-zinc-500">
          This is a fee on a bill.{" "}
          <Link href={`/dealer/bills?open=${expense.billId}`} className="text-indigo-600 underline">
            Change it on the bill
          </Link>
          .
        </p>
      ) : (
        <>
          <form action={action} onSubmit={keep(action)} className="space-y-3 text-sm">
            <input type="hidden" name="id" value={expense.id} />
            <div className="grid gap-3 sm:grid-cols-2">
              <EntryFields entry={expense} dateName="expenseDate" date={expense.expenseDate} today={today} />
            </div>
            {problem(state)}
            <div className="flex flex-wrap gap-2">
              <button name="intent" value="save" disabled={pending} className="btn-secondary">
                Save changes
              </button>
              {expense.status === "UNPAID" ? (
                <button name="intent" value="paid" disabled={pending} className="btn-primary">
                  Mark paid
                </button>
              ) : (
                <button name="intent" value="reopen" disabled={pending} className="btn-secondary">
                  Reopen
                </button>
              )}
            </div>
          </form>
          <RemoveButton kind="expense" id={expense.id} text="Delete" ask="Delete this expense?" />
        </>
      )}
    </Modal>
  );
}

export function RecurringModal({ entry, today }: { entry: RecurringData; today: string }) {
  const [state, action, pending] = useActionState<BookState, FormData>(saveRecurring, {});
  return (
    <Modal title="Edit recurring bill">
      <form action={action} onSubmit={keep(action)} className="space-y-3 text-sm">
        <input type="hidden" name="id" value={entry.id} />
        <div className="grid gap-3 sm:grid-cols-2">
          <EntryFields entry={entry} dateName="nextDate" date={entry.nextDate} today={today} />
          <Frequency value={entry.frequency} />
        </div>
        {problem(state)}
        <button disabled={pending} className="btn-primary">
          Save changes
        </button>
      </form>
      <RemoveButton kind="recurring" id={entry.id} text="Delete" ask="Stop this recurring bill?" />
    </Modal>
  );
}

export function AddExpenseForm({ recurring, today }: { recurring?: boolean; today: string }) {
  const [state, action, pending] = useActionState<BookState, FormData>(recurring ? saveRecurring : saveExpense, {});
  return (
    // Clears once saved; keeps what was typed after a mistake.
    <form key={state.done ?? 0} action={action} onSubmit={keep(action)} className="card grid gap-3 p-4 text-sm sm:grid-cols-4">
      <EntryFields dateName={recurring ? "nextDate" : "expenseDate"} today={today} />
      {recurring && <Frequency />}
      <div className="self-end">
        <button disabled={pending} className="btn-primary w-full whitespace-nowrap">
          {recurring ? "Add recurring bill" : "Add expense"}
        </button>
      </div>
      <div className="sm:col-span-4">{problem(state)}</div>
    </form>
  );
}

export function AddRebateForm({ vendors, today }: { vendors: string[]; today: string }) {
  const [state, action, pending] = useActionState<BookState, FormData>(saveRebate, {});
  return (
    <form key={state.done ?? 0} action={action} onSubmit={keep(action)} className="card grid gap-3 p-4 text-sm sm:grid-cols-3">
      <label>
        <span className="label">From</span>
        <select name="source" className="input">
          <option value="VENDOR">Vendor</option>
          <option value="GROUP">Buying group</option>
        </select>
      </label>
      <label>
        <span className="label">Vendor or group name</span>
        <input name="vendor" list="rebate-vendors" className="input" />
        <datalist id="rebate-vendors">
          {vendors.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      </label>
      <label>
        <span className="label">Amount</span>
        <input name="amount" inputMode="decimal" placeholder="0.00" className="input" />
      </label>
      <label>
        <span className="label">Received date</span>
        <input name="receivedDate" type="date" defaultValue={today} className="input" />
      </label>
      <label>
        <span className="label">Memo (optional)</span>
        <input name="memo" className="input" />
      </label>
      <div className="self-end">
        <button disabled={pending} className="btn-primary w-full">
          Add rebate
        </button>
      </div>
      <div className="sm:col-span-3">{problem(state)}</div>
    </form>
  );
}

export { RemoveButton };
