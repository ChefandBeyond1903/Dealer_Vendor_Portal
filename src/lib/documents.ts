export const documentPath = (kind: "QUOTE" | "INVOICE", id: string) =>
  `/dealer/${kind === "QUOTE" ? "quotes" : "invoices"}/${id}`;

export const documentName = (d: { kind: "QUOTE" | "INVOICE"; number: number }) =>
  `${d.kind === "QUOTE" ? "Quote" : "Invoice"} ${d.number}`;

export const PAYMENT_METHODS = ["Cash", "Card", "Check", "Zelle", "Trade-in", "Other"];

type Line = { quantity: number; unitPriceCents: number; discountCents: number };

const share = (cents: number, bps: number) => Math.round((cents * bps) / 10_000);

/** A line after its discount, which can't exceed the line or go negative. */
export const lineDiscount = (l: Line) => Math.max(0, Math.min(l.quantity * l.unitPriceCents, l.discountCents));
export const lineNet = (l: Line) => l.quantity * l.unitPriceCents - lineDiscount(l);

/**
 * The same sums as the POS: line discounts, tax on each line and on shipping,
 * then a card fee on top that isn't taxed. Null if too large to store.
 */
export function documentTotals(lines: Line[], taxBps: number, shippingCents = 0, ccFeeBps = 0) {
  const subtotalCents = lines.reduce((sum, l) => sum + l.quantity * l.unitPriceCents, 0);
  const discountCents = lines.reduce((sum, l) => sum + lineDiscount(l), 0);
  const taxCents = lines.reduce((sum, l) => sum + share(lineNet(l), taxBps), 0) + share(shippingCents, taxBps);
  const beforeFee = subtotalCents - discountCents + taxCents + shippingCents;
  const ccFeeCents = share(beforeFee, ccFeeBps);
  const totalCents = beforeFee + ccFeeCents;
  return subtotalCents <= 2_000_000_000 && totalCents <= 2_000_000_000
    ? { subtotalCents, discountCents, taxCents, ccFeeCents, totalCents }
    : null;
}
