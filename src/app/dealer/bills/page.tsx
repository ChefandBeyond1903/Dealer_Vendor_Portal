import { BillModal, ExpenseModal, RecurringModal } from "@/components/BillForms";
import { BillsView } from "@/components/BillsView";
import { Portal } from "@/components/Portal";
import { postDueRecurring } from "@/lib/billBooks";
import { listApprovedVendors, listBooks, requireCompanyType } from "@/lib/dal";
import { businessDay } from "@/lib/terms";

type Params = { open?: string; expense?: string; recurring?: string };

export default async function BillsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const viewer = await requireCompanyType("DEALER", "bills");
  const { open, expense, recurring: recurringId } = await searchParams;
  // Recurring bills post themselves when the page is opened, as in the POS.
  await postDueRecurring(viewer.company.id);
  const [books, vendors] = await Promise.all([listBooks(viewer), listApprovedVendors(viewer)]);
  const today = businessDay();

  const bills = books.bills.map(({ vendor, purchaseOrder, ...b }) => ({
    ...b,
    vendorName: vendor.name,
    poId: purchaseOrder.id,
    poNumber: purchaseOrder.number,
  }));
  // Looked up in the dealer's own records, so another dealer's id opens nothing.
  const openBill = bills.find((b) => b.id === open);
  const openExpense = books.expenses.find((e) => e.id === expense);
  const openRecurring = books.recurring.find((r) => r.id === recurringId);

  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <BillsView
        bills={bills}
        expenses={books.expenses}
        recurring={books.recurring}
        rebates={books.rebates}
        vendors={vendors.map((v) => v.name)}
        today={today}
      />
      {openBill && <BillModal key={openBill.id} bill={openBill} today={today} />}
      {openExpense && <ExpenseModal key={openExpense.id} expense={openExpense} today={today} />}
      {openRecurring && <RecurringModal key={openRecurring.id} entry={openRecurring} today={today} />}
    </Portal>
  );
}
