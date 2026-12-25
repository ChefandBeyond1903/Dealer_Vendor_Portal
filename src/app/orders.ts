"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getViewer, requireCompanyType } from "@/lib/dal";
import { effectiveDiscount, netCost } from "@/lib/pricing";
import { syncBillExpenses } from "@/lib/billBooks";
import { nextInvoiceNumber } from "@/lib/invoiceNumber";
import { businessDay, DEFAULT_TERMS_DAYS } from "@/lib/terms";
import { can } from "@/lib/permissions";
import { only } from "@/lib/dal";
import { optionalMoney } from "@/lib/productInput";
import { estimateShipping } from "@/lib/shipping";

export type OrderState = { error?: string };

const MAX_CENTS = 2_000_000_000;

/** Thrown inside a transaction, so that everything done in it is rolled back. */
class Refused extends Error {}

/** Forms send line breaks as CR LF. */
const lines = (max: number, tooLong: string) =>
  z.string().transform((v) => v.replace(/\r\n/g, "\n").trim()).pipe(z.string().max(max, tooLong)).default("");

const orderSchema = z.object({
  id: z.uuid(),
  vendorId: z.string().min(1),
  warehouseId: z.string().min(1, "Choose a warehouse."),
  note: lines(500, "The message is too long."),
  shipTo: lines(500, "The ship-to address is too long."),
  shipVia: z.string().trim().max(80).default(""),
  memo: lines(1000, "The memo is too long."),
  intent: z.enum(["save", "send"]),
  // The total on screen when "send" was pressed.
  expectedTotal: z.coerce.number().int().min(0),
});

/**
 * "Save" keeps a draft. "Save and Send" also takes the stock and creates the
 * vendor's sales order — all in one transaction, or none of it.
 */
export async function placeOrder(_: OrderState, form: FormData): Promise<OrderState> {
  const viewer = await requireCompanyType("DEALER", "purchase_orders");
  const dealerId = viewer.company.id;
  const parsed = orderSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const send = d.intent === "send";

  // Only quantities are taken from the browser; prices are read below.
  const wanted = new Map<string, number>();
  for (const [key, value] of form) {
    if (!key.startsWith("qty_") || typeof value !== "string" || !value.trim()) continue;
    if (!/^\d{1,5}$/.test(value.trim())) return { error: "Quantities must be whole numbers from 0 to 99999." };
    if (Number(value) > 0) wanted.set(key.slice(4), Number(value));
  }
  if (!wanted.size) return { error: "Enter a quantity for at least one product." };

  let outcome: "saved" | "sent" | "already";
  try {
    outcome = await db.$transaction(async (tx) => {
      const existing = await tx.purchaseOrder.findUnique({ where: { id: d.id } });
      if (existing && existing.dealerId !== dealerId) throw new Refused("Order not found.");
      if (existing && existing.status !== "DRAFT") return "already";
      const vendorId = existing?.vendorId ?? d.vendorId;

      const link = await tx.connection.findFirst({
        where: { dealerId, vendorId, status: "APPROVED", vendor: { status: "APPROVED" } },
        select: { discountBps: true, group: { select: { discountBps: true } } },
      });
      if (!link) throw new Refused("This vendor no longer has you approved.");
      const warehouse = await tx.warehouse.findFirst({ where: { id: d.warehouseId, vendorId } });
      if (!warehouse) throw new Refused("Choose a warehouse.");
      const products = await tx.product.findMany({ where: { id: { in: [...wanted.keys()] }, vendorId, active: true } });
      if (products.length !== wanted.size) throw new Refused("A product on this order is no longer available.");

      const bps = effectiveDiscount(link);
      const lines = products.map((p) => ({
        productId: p.id,
        modelNumber: p.modelNumber,
        description: p.description,
        quantity: wanted.get(p.id)!,
        unitCostCents: netCost(p.listPriceCents, bps),
        customerProject: String(form.get(`proj_${p.id}`) ?? "").trim().slice(0, 120),
      }));
      const subtotalCents = lines.reduce((sum, l) => sum + l.quantity * l.unitCostCents, 0);
      if (subtotalCents > MAX_CENTS) throw new Refused("This order is too large. Split it into smaller orders.");
      const rule = await tx.shippingRule.findUnique({
        where: { vendorId },
        include: { rates: { orderBy: { minimum: "asc" } } },
      });
      const units = lines.reduce((sum, l) => sum + l.quantity, 0);
      const freightCents = estimateShipping(rule, units, subtotalCents).shippingCents;
      if (send && d.expectedTotal !== subtotalCents + (freightCents ?? 0)) {
        throw new Refused("Prices or freight changed since you opened this page. Check the new total and send again.");
      }

      // Only one of this dealer's own documents can be linked.
      const forDocument = String(form.get("documentId") ?? "");
      const linked = forDocument
        ? await tx.document.findFirst({ where: { id: forDocument, dealerId }, select: { id: true } })
        : null;
      const data = {
        ...(linked ? { documentId: linked.id } : {}),
        warehouseId: warehouse.id, note: d.note, shipTo: d.shipTo, shipVia: d.shipVia, memo: d.memo,
        createdBy: viewer.name, subtotalCents, freightCents,
      };
      if (existing) {
        await tx.purchaseOrderLine.deleteMany({ where: { orderId: d.id } });
        await tx.purchaseOrder.update({ where: { id: d.id }, data: { ...data, lines: { create: lines } } });
      } else {
        const last = await tx.purchaseOrder.aggregate({ where: { dealerId }, _max: { number: true } });
        await tx.purchaseOrder.create({
          data: { ...data, id: d.id, dealerId, vendorId, number: (last._max.number ?? 1000) + 1, lines: { create: lines } },
        });
      }
      if (!send) return "saved";

      // Claim the draft first: only one send can move it out of DRAFT.
      const claimed = await tx.purchaseOrder.updateMany({
        where: { id: d.id, dealerId, status: "DRAFT" },
        data: { status: "SENT", sentAt: new Date() },
      });
      if (!claimed.count) return "already";

      const last = await tx.salesOrder.aggregate({ where: { vendorId }, _max: { number: true } });
      const number = (last._max.number ?? 1000) + 1;
      await tx.salesOrder.create({ data: { vendorId, number, purchaseOrderId: d.id } });

      for (const line of lines) {
        const key = { productId: line.productId, warehouseId: warehouse.id };
        // The "enough stock" test is part of the update, so it can't oversell.
        const taken = await tx.stock.updateMany({
          where: { ...key, available: { gte: line.quantity } },
          data: { available: { decrement: line.quantity } },
        });
        if (!taken.count) {
          const left = await tx.stock.findUnique({ where: { productId_warehouseId: key } });
          throw new Refused(`Only ${left?.available ?? 0} of ${line.modelNumber} available in ${warehouse.name}.`);
        }
        const now = await tx.stock.findUniqueOrThrow({ where: { productId_warehouseId: key } });
        await tx.stockChange.create({
          data: {
            ...key,
            vendorId,
            modelNumber: line.modelNumber,
            warehouseName: warehouse.name,
            // The dealer company, not the person: the vendor reads this.
            userName: viewer.company.name,
            type: "ORDER",
            availableBefore: now.available + line.quantity,
            availableAfter: now.available,
            onOrderBefore: now.onOrder,
            onOrderAfter: now.onOrder,
            etaBefore: now.eta,
            etaAfter: now.eta,
            note: `Sales order ${number}`,
          },
        });
      }
      return "sent";
    });
  } catch (err) {
    if (err instanceof Refused) {
      revalidatePath("/dealer/orders", "layout");
      return { error: err.message };
    }
    // The same form submitted twice at once: the other request created it.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: "This order was already submitted. Check your order list." };
    }
    throw err;
  }
  revalidatePath("/dealer/orders", "layout");
  revalidatePath("/vendor", "layout");
  redirect(`/dealer/orders/${d.id}?done=${outcome}`);
}

export async function deleteDraft(form: FormData): Promise<void> {
  const viewer = await requireCompanyType("DEALER", "purchase_orders");
  await db.purchaseOrder.deleteMany({
    where: { id: String(form.get("orderId") ?? ""), dealerId: viewer.company.id, status: "DRAFT" },
  });
  revalidatePath("/dealer/orders", "layout");
  redirect("/dealer/orders");
}

/**
 * Cancels a sent order, by either side. Only an order still waiting to ship can
 * change, so stock is returned once at most.
 */
export async function changeOrder(_: OrderState, form: FormData): Promise<OrderState> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const id = String(form.get("orderId") ?? "");
  const isVendor = viewer.company.type === "VENDOR";
  const mine = isVendor ? { id, vendorId: viewer.company.id, warehouseId: only(viewer) } : { id, dealerId: viewer.company.id };
  if (form.get("intent") !== "cancel" || !can(viewer, isVendor ? "sales_orders" : "purchase_orders")) return { error: "Not allowed." };

  const done = await db.$transaction(async (tx) => {
    const { count } = await tx.purchaseOrder.updateMany({
      where: { ...mine, status: "SENT" },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancelledBy: viewer.company.name },
    });
    if (!count) return false;

    const order = await tx.purchaseOrder.findUniqueOrThrow({
      where: { id },
      include: { lines: true, warehouse: true, salesOrder: true },
    });
    for (const line of order.lines) {
      // Products on open orders can't be deleted, so this is only a safeguard.
      if (!line.productId) continue;
      const key = { productId: line.productId, warehouseId: order.warehouseId };
      const now = await tx.stock.upsert({
        where: { productId_warehouseId: key },
        update: { available: { increment: line.quantity } },
        create: { ...key, available: line.quantity },
      });
      await tx.stockChange.create({
        data: {
          ...key,
          vendorId: order.vendorId,
          modelNumber: line.modelNumber,
          warehouseName: order.warehouse.name,
          userName: isVendor ? viewer.name : viewer.company.name,
          type: "ORDER_CANCELLED",
          availableBefore: now.available - line.quantity,
          availableAfter: now.available,
          onOrderBefore: now.onOrder,
          onOrderAfter: now.onOrder,
          etaBefore: now.eta,
          etaAfter: now.eta,
          note: `Sales order ${order.salesOrder?.number}`,
        },
      });
    }
    return true;
  });
  revalidatePath("/dealer/orders", "layout");
  revalidatePath("/vendor", "layout");
  return done ? {} : { error: "This order has already shipped or been cancelled." };
}

const shipSchema = z.object({
  orderId: z.string().min(1),
  carrier: z.string().trim().min(1, "Enter the carrier.").max(80),
  trackingNumber: z.string().trim().min(1, "Enter the tracking number.").max(100),
  // Blank numbers the invoice automatically.
  invoiceNumber: z.string().trim().max(40, "The invoice number is too long.").default(""),
});

/**
 * "Save and Ship": marks the order shipped and creates the dealer's bill, both or
 * neither. Only a SENT order can move, so there is one bill per order.
 */
export async function shipOrder(_: OrderState, form: FormData): Promise<OrderState> {
  const viewer = await requireCompanyType("VENDOR", "sales_orders");
  const vendorId = viewer.company.id;
  const parsed = shipSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { orderId: id, carrier, trackingNumber, invoiceNumber: typed } = parsed.data;
  const freight = optionalMoney("Freight").safeParse(String(form.get("freight") ?? ""));
  if (!freight.success) return { error: freight.error.issues[0].message };

  try {
    await db.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findFirst({
        where: { id, vendorId, warehouseId: only(viewer) },
        include: { salesOrder: true, lines: true, vendor: { select: { name: true } } },
      });
      if (!order?.salesOrder) throw new Refused("Order not found.");
      // An order sent without a freight price needs one before it can be billed.
      const freightCents = order.freightCents ?? freight.data;
      if (freightCents === null) throw new Refused("Enter the freight charge (0 if free).");

      const claimed = await tx.purchaseOrder.updateMany({
        where: { id, vendorId, status: "SENT" },
        data: { status: "SHIPPED", shippedAt: new Date(), carrier, trackingNumber, freightCents },
      });
      if (!claimed.count) throw new Refused("This order has already shipped or been cancelled.");

      const link = await tx.connection.findUnique({
        where: { vendorId_dealerId: { vendorId, dealerId: order.dealerId } },
        select: { termsDays: true },
      });
      const termsDays = link?.termsDays ?? DEFAULT_TERMS_DAYS;
      const invoiceNumber = typed || (await nextInvoiceNumber(tx, vendorId));
      if (await tx.salesOrder.count({ where: { vendorId, invoiceNumber } })) {
        throw new Refused(`You already have an invoice ${invoiceNumber}.`);
      }
      await tx.salesOrder.update({
        where: { id: order.salesOrder.id },
        data: { invoiceNumber, invoiceDate: businessDay(), termsDays, dueDate: businessDay(termsDays) },
      });
      const bill = await tx.bill.create({
        data: {
          billNumber: invoiceNumber,
          billDate: businessDay(),
          vendorAmountCents: order.subtotalCents + freightCents,
          shippingCents: freightCents,
          lines: {
            create: order.lines.map((l) => ({
              modelNumber: l.modelNumber, description: l.description, quantity: l.quantity, unitCostCents: l.unitCostCents,
            })),
          },
          vendorId,
          dealerId: order.dealerId,
          purchaseOrderId: id,
          salesOrderNumber: order.salesOrder.number,
          amountCents: order.subtotalCents + freightCents,
          termsDays,
          dueDate: businessDay(termsDays),
        },
      });
      await syncBillExpenses(tx, bill, order.vendor.name);
    });
  } catch (err) {
    if (!(err instanceof Refused)) throw err;
    revalidatePath("/vendor", "layout");
    return { error: err.message };
  }
  revalidatePath("/vendor", "layout");
  revalidatePath("/dealer", "layout");
  return {};
}

/** Changes the number on a shipped order's invoice. */
export async function setInvoiceNumber(_: OrderState, form: FormData): Promise<OrderState> {
  const viewer = await requireCompanyType("VENDOR", "invoices");
  const vendorId = viewer.company.id;
  const id = String(form.get("orderId") ?? "");
  const invoiceNumber = String(form.get("invoiceNumber") ?? "").trim();
  if (!invoiceNumber || invoiceNumber.length > 40) return { error: "Enter an invoice number of up to 40 characters." };

  try {
    await db.$transaction(async (tx) => {
      const sale = await tx.salesOrder.findFirst({ where: { purchaseOrderId: id, vendorId, invoiceNumber: { not: null }, purchaseOrder: { warehouseId: only(viewer) } } });
      if (!sale) throw new Refused("Invoice not found.");
      if (await tx.salesOrder.count({ where: { vendorId, invoiceNumber, id: { not: sale.id } } })) {
        throw new Refused(`You already have an invoice ${invoiceNumber}.`);
      }
      await tx.salesOrder.update({ where: { id: sale.id }, data: { invoiceNumber } });
      // The dealer's bill follows, unless the dealer typed a number of their own.
      const bill = await tx.bill.findFirst({
        where: { purchaseOrderId: id, vendorId, billNumber: sale.invoiceNumber! },
        include: { vendor: { select: { name: true } } },
      });
      if (!bill) return;
      const { vendor, ...current } = bill;
      await syncBillExpenses(tx, await tx.bill.update({ where: { id: current.id }, data: { billNumber: invoiceNumber } }), vendor.name);
    });
  } catch (err) {
    if (!(err instanceof Refused)) throw err;
    return { error: err.message };
  }
  revalidatePath("/vendor", "layout");
  revalidatePath("/dealer", "layout");
  return {};
}

/** Adds a shipped order's items to the dealer's own inventory, once. */
export async function receiveOrder(_: OrderState, form: FormData): Promise<OrderState> {
  const viewer = await requireCompanyType("DEALER", "purchase_orders");
  const dealerId = viewer.company.id;
  const id = String(form.get("orderId") ?? "");

  const done = await db.$transaction(async (tx) => {
    const claimed = await tx.purchaseOrder.updateMany({
      where: { id, dealerId, status: "SHIPPED", receivedAt: null },
      data: { receivedAt: new Date() },
    });
    if (!claimed.count) return false;
    // What the dealer's bill says arrived, if they corrected it.
    const billed = await tx.billLine.findMany({ where: { bill: { purchaseOrderId: id, dealerId } } });
    for (const line of billed.length ? billed : await tx.purchaseOrderLine.findMany({ where: { orderId: id } })) {
      if (!line.quantity) continue;
      const key = { dealerId, modelKey: line.modelNumber.toLowerCase() };
      const item = await tx.dealerItem.findUnique({ where: { dealerId_modelKey: key } });
      if (item) {
        // Keeps the dealer's own description and cost.
        await tx.dealerItem.update({
          where: { id: item.id },
          data: { quantity: { increment: line.quantity }, costCents: item.costCents ?? line.unitCostCents },
        });
      } else {
        await tx.dealerItem.create({
          data: {
            ...key,
            modelNumber: line.modelNumber,
            description: line.description,
            quantity: line.quantity,
            costCents: line.unitCostCents,
          },
        });
      }
    }
    return true;
  });
  revalidatePath("/dealer", "layout");
  return done ? {} : { error: "This order can't be received, or already has been." };
}
