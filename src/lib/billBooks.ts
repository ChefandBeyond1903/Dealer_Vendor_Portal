import "server-only";
import type { Bill, Prisma } from "@prisma/client";
import { BILL_FEE_CATEGORIES, nextRecurDate, RECUR_LEAD_DAYS } from "@/lib/billMath";
import { db } from "@/lib/db";
import { businessDay } from "@/lib/terms";

/** Keeps one operating expense for each fee on a bill, as the POS does. */
export async function syncBillExpenses(tx: Prisma.TransactionClient, bill: Bill, vendorName: string) {
  await tx.expense.deleteMany({ where: { billId: bill.id } });
  const label = bill.billNumber ? `bill #${bill.billNumber}` : "vendor bill";
  for (const [field, category] of Object.entries(BILL_FEE_CATEGORIES)) {
    const amountCents = bill[field as keyof typeof BILL_FEE_CATEGORIES];
    if (amountCents <= 0) continue;
    await tx.expense.create({
      data: {
        dealerId: bill.dealerId,
        billId: bill.id,
        category,
        payee: vendorName,
        amountCents,
        expenseDate: bill.billDate,
        status: bill.status === "PAID" ? "PAID" : "UNPAID",
        paymentMethod: bill.paymentMethod,
        memo: `${category} on ${label}`,
      },
    });
  }
}

/** Posts every recurring expense that's due, or due within a few days. */
export async function postDueRecurring(dealerId: string) {
  const until = businessDay(RECUR_LEAD_DAYS);
  await db.$transaction(async (tx) => {
    const due = await tx.recurringExpense.findMany({ where: { dealerId, active: true, nextDate: { lte: until } } });
    for (const r of due) {
      let next = r.nextDate;
      for (let n = 0; next <= until && n < 60; n++) {
        await tx.expense.create({
          data: {
            dealerId,
            category: r.category,
            payee: r.payee,
            amountCents: r.amountCents,
            expenseDate: next,
            memo: r.memo,
            status: r.status,
            paymentMethod: r.paymentMethod,
          },
        });
        next = nextRecurDate(next, r.frequency, r.anchorDay);
      }
      await tx.recurringExpense.update({ where: { id: r.id }, data: { nextDate: next } });
    }
  });
}
