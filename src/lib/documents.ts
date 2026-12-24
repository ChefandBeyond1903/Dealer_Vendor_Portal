export const documentPath = (kind: "QUOTE" | "INVOICE", id: string) =>
  `/dealer/${kind === "QUOTE" ? "quotes" : "invoices"}/${id}`;

export const documentName = (d: { kind: "QUOTE" | "INVOICE"; number: number }) =>
  `${d.kind === "QUOTE" ? "Quote" : "Invoice"} ${d.number}`;

/** Totals in cents, or null if they're too large to store. */
export function documentTotals(lines: { quantity: number; unitPriceCents: number }[], taxBps: number) {
  const subtotalCents = lines.reduce((sum, l) => sum + l.quantity * l.unitPriceCents, 0);
  const taxCents = Math.round((subtotalCents * taxBps) / 10_000);
  const totalCents = subtotalCents + taxCents;
  return totalCents <= 2_000_000_000 ? { subtotalCents, taxCents, totalCents } : null;
}
