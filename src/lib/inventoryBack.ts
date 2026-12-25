import "server-only";
import type { Prisma } from "@prisma/client";

/** Puts an invoice's items back into the dealer's inventory. */
export async function putBack(
  tx: Prisma.TransactionClient,
  dealerId: string,
  lines: { modelNumber: string; description: string; quantity: number; fromInventory: boolean }[],
) {
  for (const line of lines.filter((l) => l.fromInventory)) {
    const key = { dealerId, modelKey: line.modelNumber.toLowerCase() };
    await tx.dealerItem.upsert({
      where: { dealerId_modelKey: key },
      update: { quantity: { increment: line.quantity } },
      create: { ...key, modelNumber: line.modelNumber, description: line.description, quantity: line.quantity },
    });
  }
}
