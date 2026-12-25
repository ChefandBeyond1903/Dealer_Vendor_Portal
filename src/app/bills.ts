"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { syncBillExpenses } from "@/lib/billBooks";
import { billTotal, FREQUENCIES } from "@/lib/billMath";
import { requireCompanyType } from "@/lib/dal";
import { db } from "@/lib/db";
import { money } from "@/lib/productInput";
import { businessDay, TERMS_DAYS } from "@/lib/terms";

/* A dealer's bills, expenses and rebates. The dealer id always comes from the session. */

export type BookState = { error?: string; done?: number };

class Refused extends Error {}

const read = (form: FormData, name: string, max = 200) => String(form.get(name) ?? "").trim().slice(0, max);
const isDay = (v: string) => z.iso.date().safeParse(v).success;

/** A dollar box; blank is zero. */
function cents(value: string, label: string) {
  const parsed = money(label).safeParse(value || "0");
  if (!parsed.success) throw new Refused(parsed.error.issues[0].message);
  return parsed.data;
}

function percent(value: string, label: string) {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n < 0 || n > 100) throw new Refused(`${label}: enter a percentage from 0 to 100.`);
  return Math.round(n * 100);
}

async function attempt(work: () => Promise<unknown>): Promise<BookState> {
  try {
    await work();
  } catch (err) {
    if (err instanceof Refused) return { error: err.message };
    throw err;
  }
  revalidatePath("/dealer", "layout");
  return { done: Date.now() };
}

/** "Save changes", "Mark paid" or "Reopen" on one bill. */
export async function saveBill(_: BookState, form: FormData): Promise<BookState> {
  const viewer = await requireCompanyType("DEALER", "bills");
  const dealerId = viewer.company.id;
  const id = read(form, "billId");
  const intent = read(form, "intent");

  const result = await attempt(() =>
    db.$transaction(async (tx) => {
      const bill = await tx.bill.findFirst({
        where: { id, dealerId },
        include: { lines: true, vendor: { select: { name: true } }, purchaseOrder: { select: { receivedAt: true } } },
      });
      if (!bill) throw new Refused("Bill not found.");
      if (intent === "reopen") {
        const open = await tx.bill.update({ where: { id }, data: { status: "OPEN", paidAt: null, paidOn: "" } });
        return syncBillExpenses(tx, open, bill.vendor.name);
      }
      // A second press of "Mark paid" changes nothing.
      if (intent === "paid" && bill.status === "PAID") return;

      // A box that wasn't sent keeps what the bill has.
      const has = (name: string) => form.has(name);
      const dollars = (name: string, label: string, now: number) => (has(name) ? cents(read(form, name), label) : now);

      let items = 0;
      for (const line of bill.lines) {
        const typed = has(`line_${line.id}_qty`) ? read(form, `line_${line.id}_qty`) : String(line.quantity);
        if (!/^\d{1,5}$/.test(typed)) throw new Refused("Quantities must be whole numbers from 0 to 99999.");
        const quantity = Number(typed);
        const unitCostCents = dollars(`line_${line.id}_cost`, "Unit cost", line.unitCostCents);
        items += quantity * unitCostCents;
        const change = quantity - line.quantity;
        // Items already taken into inventory follow the correction.
        if (change && bill.purchaseOrder.receivedAt) {
          const { count } = await tx.dealerItem.updateMany({
            where: { dealerId, modelKey: line.modelNumber.toLowerCase(), quantity: { gte: Math.max(0, -change) } },
            data: { quantity: { increment: change } },
          });
          if (!count) throw new Refused(`You don't have enough ${line.modelNumber} in your inventory to lower that quantity.`);
        }
        await tx.billLine.update({ where: { id: line.id }, data: { quantity, unitCostCents } });
      }

      const bps = has("processingPct") && read(form, "processingMode") === "%" ? percent(read(form, "processingPct"), "Processing fee") : null;
      const fees = {
        shippingCents: dollars("shipping", "Shipping cost", bill.shippingCents),
        minOrderFeeCents: dollars("minOrder", "Minimum order fee", bill.minOrderFeeCents),
        dropShipFeeCents: dollars("dropShip", "Drop ship fee", bill.dropShipFeeCents),
        processingFeeCents:
          bps !== null ? Math.round((items * bps) / 10_000) : dollars("processing", "Processing fee", bill.processingFeeCents),
        earlyPayDiscountBps: has("earlyPct") ? percent(read(form, "earlyPct"), "Early-pay discount") : bill.earlyPayDiscountBps,
        vendorCreditCents: dollars("credit", "Vendor credit", bill.vendorCreditCents),
      };
      const amountCents = billTotal(items, fees);
      if (amountCents < 0) throw new Refused("The credit and discount are more than the bill.");
      if (amountCents > 2_000_000_000) throw new Refused("This total is too large.");

      const date = (name: string, now: string) => {
        if (!has(name)) return now;
        const v = read(form, name);
        if (!isDay(v)) throw new Refused("Enter a valid date.");
        return v;
      };
      const termsDays = has("terms") ? Number(read(form, "terms")) : bill.termsDays;
      if (!TERMS_DAYS.includes(termsDays)) throw new Refused("Choose terms from the list.");
      const paying = intent === "paid" || bill.status === "PAID";
      const paidOn = paying ? date("paidOn", bill.paidOn || businessDay()) || businessDay() : "";
      if (paidOn > businessDay()) throw new Refused("The paid date can't be in the future.");

      const saved = await tx.bill.update({
        where: { id },
        data: {
          ...fees,
          amountCents,
          processingFeeBps: bps ?? (has("processing") ? 0 : bill.processingFeeBps),
          billNumber: has("billNumber") ? read(form, "billNumber", 60) : bill.billNumber,
          billDate: date("billDate", bill.billDate),
          dueDate: date("dueDate", bill.dueDate),
          termsDays,
          memo: has("memo") ? read(form, "memo", 1000) : bill.memo,
          paymentMethod: (has("paymentMethod") ? read(form, "paymentMethod", 40) : bill.paymentMethod) || "Check",
          status: paying ? "PAID" : "OPEN",
          paidOn,
          paidAt: paying ? new Date(`${paidOn}T12:00:00Z`) : null,
        },
      });
      await syncBillExpenses(tx, saved, bill.vendor.name);
    }),
  );
  if (result.error) return result;
  redirect("/dealer/bills");
}

export async function deleteBill(form: FormData): Promise<void> {
  const viewer = await requireCompanyType("DEALER", "bills");
  await db.bill.deleteMany({ where: { id: read(form, "billId"), dealerId: viewer.company.id } });
  revalidatePath("/dealer", "layout");
  redirect("/dealer/bills");
}

function expenseFields(form: FormData, dateName: string) {
  const category = read(form, "category", 80);
  if (!category) throw new Refused("Enter a category.");
  const amountCents = cents(read(form, "amount"), "Amount");
  if (!amountCents) throw new Refused("Enter an amount.");
  const date = read(form, dateName);
  if (!isDay(date)) throw new Refused("Enter a valid date.");
  return {
    date,
    data: {
      category,
      amountCents,
      payee: read(form, "payee", 120),
      memo: read(form, "memo", 500),
      paymentMethod: read(form, "paymentMethod", 40) || "Check",
      status: read(form, "status") === "UNPAID" ? "UNPAID" : "PAID",
    },
  };
}

/** Adds an operating expense, or changes one when the form carries an id. */
export async function saveExpense(_: BookState, form: FormData): Promise<BookState> {
  const viewer = await requireCompanyType("DEALER", "bills");
  const dealerId = viewer.company.id;
  const id = read(form, "id");
  const intent = read(form, "intent");
  const result = await attempt(async () => {
    const { date, data } = expenseFields(form, "expenseDate");
    if (intent === "paid") data.status = "PAID";
    if (intent === "reopen") data.status = "UNPAID";
    if (!id) return db.expense.create({ data: { ...data, expenseDate: date, dealerId } });
    // A bill's own fees are changed on the bill.
    const { count } = await db.expense.updateMany({ where: { id, dealerId, billId: null }, data: { ...data, expenseDate: date } });
    if (!count) throw new Refused("Expense not found.");
  });
  if (result.error || !id) return result;
  redirect("/dealer/bills");
}

export async function saveRecurring(_: BookState, form: FormData): Promise<BookState> {
  const viewer = await requireCompanyType("DEALER", "bills");
  const dealerId = viewer.company.id;
  const id = read(form, "id");
  const result = await attempt(async () => {
    const { date, data } = expenseFields(form, "nextDate");
    const frequency = read(form, "frequency");
    if (!Object.hasOwn(FREQUENCIES, frequency)) throw new Refused("Choose how often it repeats.");
    const all = { ...data, frequency, nextDate: date, anchorDay: Number(date.slice(8)) };
    if (!id) return db.recurringExpense.create({ data: { ...all, dealerId } });
    const { count } = await db.recurringExpense.updateMany({ where: { id, dealerId }, data: all });
    if (!count) throw new Refused("Recurring bill not found.");
  });
  if (result.error || !id) return result;
  redirect("/dealer/bills");
}

export async function saveRebate(_: BookState, form: FormData): Promise<BookState> {
  const viewer = await requireCompanyType("DEALER", "bills");
  return attempt(async () => {
    const vendor = read(form, "vendor", 120);
    if (!vendor) throw new Refused("Choose or type who paid the rebate.");
    const amountCents = cents(read(form, "amount"), "Amount");
    if (!amountCents) throw new Refused("Enter the rebate amount.");
    const receivedDate = read(form, "receivedDate");
    if (!isDay(receivedDate)) throw new Refused("Enter a valid date.");
    const source = read(form, "source") === "GROUP" ? "GROUP" : "VENDOR";
    await db.vendorRebate.create({
      data: { dealerId: viewer.company.id, source, vendor, amountCents, receivedDate, memo: read(form, "memo", 500) },
    });
  });
}

/** Removes one of the dealer's own expenses, recurring bills or rebates. */
export async function removeEntry(form: FormData): Promise<void> {
  const viewer = await requireCompanyType("DEALER", "bills");
  const where = { id: read(form, "id"), dealerId: viewer.company.id };
  const kind = read(form, "kind");
  if (kind === "expense") await db.expense.deleteMany({ where: { ...where, billId: null } });
  if (kind === "recurring") await db.recurringExpense.deleteMany({ where });
  if (kind === "rebate") await db.vendorRebate.deleteMany({ where });
  revalidatePath("/dealer", "layout");
  redirect("/dealer/bills");
}
