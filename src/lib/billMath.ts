/* The POS's bill rules, shared by the screen and the server. */

export const BILL_METHODS = ["Check", "Cash", "Card", "Bank transfer", "Zelle"];

export const BILL_FEE_CATEGORIES = {
  shippingCents: "Shipping & postage",
  minOrderFeeCents: "Minimum Order Fee",
  dropShipFeeCents: "Drop Ship Fee",
  processingFeeCents: "Processing Fee",
} as const;

export const EXPENSE_CATEGORIES = [
  "Rent", "Electricity", "Water", "Gas", "Internet", "Phone", "Trash / Waste", "Insurance", "Payroll", "Payroll taxes",
  "Marketing / Advertising", "Office supplies", "Repairs & maintenance", "Vehicle / Fuel", "Software / Subscriptions",
  "Bank & merchant fees", "Professional fees", "Licenses & permits", "Travel", "Meals & entertainment",
  "Shipping & postage", "Cleaning", "Security", "Equipment rental", "Property taxes", "Miscellaneous",
];

export const FREQUENCIES: Record<string, string> = { WEEKLY: "Weekly", MONTHLY: "Monthly", QUARTERLY: "Every 3 months", YEARLY: "Yearly" };

/** A recurring bill shows up this many days before it's due. */
export const RECUR_LEAD_DAYS = 5;

/** Taken off the items after any vendor credit, never off fees. */
export const earlyPayDiscountCents = (itemsCents: number, bps: number, creditCents = 0) =>
  Math.round((Math.max(0, itemsCents - Math.max(0, creditCents)) * bps) / 10_000);

export type Fees = {
  shippingCents: number;
  minOrderFeeCents: number;
  dropShipFeeCents: number;
  processingFeeCents: number;
  earlyPayDiscountBps: number;
  vendorCreditCents: number;
};

export const billTotal = (itemsCents: number, f: Fees) =>
  itemsCents +
  f.shippingCents +
  f.minOrderFeeCents +
  f.dropShipFeeCents +
  f.processingFeeCents -
  earlyPayDiscountCents(itemsCents, f.earlyPayDiscountBps, f.vendorCreditCents) -
  f.vendorCreditCents;

/** The next date after `day` (YYYY-MM-DD). Month ends are clamped, so the 31st becomes the 28th. */
export function nextRecurDate(day: string, frequency: string, anchorDay = Number(day.slice(8))): string {
  const d = new Date(day);
  if (frequency === "WEEKLY") d.setUTCDate(d.getUTCDate() + 7);
  else {
    const months = frequency === "YEARLY" ? 12 : frequency === "QUARTERLY" ? 3 : 1;
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + months);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(anchorDay, last));
  }
  return d.toISOString().slice(0, 10);
}
