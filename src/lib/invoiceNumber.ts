import "server-only";
import type { Prisma } from "@prisma/client";

/**
 * A vendor's next invoice number. It follows the last one issued, so after
 * typing "A-500" the next is "A-501". The first is INV-1001.
 */
export async function nextInvoiceNumber(tx: Prisma.TransactionClient, vendorId: string): Promise<string> {
  const last = await tx.salesOrder.findFirst({
    where: { vendorId, invoiceNumber: { not: null } },
    orderBy: [{ purchaseOrder: { shippedAt: "desc" } }, { number: "desc" }],
    select: { invoiceNumber: true },
  });
  const [, prefix, digits] = last?.invoiceNumber?.match(/^(.*?)(\d{1,15})$/) ?? [null, "INV-", "1000"];
  for (let n = Number(digits) + 1; ; n++) {
    const candidate = `${prefix}${String(n).padStart(digits.length, "0")}`;
    if (!(await tx.salesOrder.count({ where: { vendorId, invoiceNumber: candidate } }))) return candidate;
  }
}
