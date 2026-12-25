"use server";

import { Prisma, type StockChangeType } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { only, requireCompanyType, type Viewer } from "@/lib/dal";
import { db } from "@/lib/db";
import { businessDay } from "@/lib/terms";
import { PAYMENT_METHODS } from "@/lib/documents";

/* A warehouse's own purchase orders to its suppliers, and their bills. */

export type PurchaseState = { error?: string; done?: string };

class Refused extends Error {}

const read = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const day = z.union([z.literal(""), z.iso.date("Enter a date.")]);
const cents = (value: string) => (/^\d{1,7}(\.\d{1,2})?$/.test(value) ? Math.round(Number(value) * 100) : null);
const refresh = () => revalidatePath("/vendor", "layout");

/** Moves a warehouse's stock for one order line and writes it in the history. */
async function move(
  tx: Prisma.TransactionClient,
  viewer: Viewer,
  warehouse: { id: string; name: string },
  line: { productId: string | null; modelNumber: string; quantity: number },
  change: { onOrder: number; available: number; eta?: string; type: StockChangeType; note: string },
) {
  if (!line.productId || !(await tx.product.count({ where: { id: line.productId } }))) return;
  const key = { productId: line.productId, warehouseId: warehouse.id };
  const before = await tx.stock.findUnique({ where: { productId_warehouseId: key } });
  const onOrder = Math.max(0, (before?.onOrder ?? 0) + change.onOrder);
  const after = {
    onOrder,
    available: (before?.available ?? 0) + change.available,
    eta: onOrder ? change.eta || (before?.eta ?? null) : null,
  };
  await tx.stock.upsert({ where: { productId_warehouseId: key }, update: after, create: { ...key, ...after } });
  await tx.stockChange.create({
    data: {
      vendorId: viewer.company.id,
      warehouseId: warehouse.id,
      productId: line.productId,
      modelNumber: line.modelNumber,
      warehouseName: warehouse.name,
      userName: viewer.name,
      type: change.type,
      availableBefore: before?.available ?? 0,
      availableAfter: after.available,
      onOrderBefore: before?.onOrder ?? 0,
      onOrderAfter: after.onOrder,
      etaBefore: before?.eta ?? null,
      etaAfter: after.eta,
      note: change.note,
    },
  });
}

/** Creates a purchase order for one warehouse; its items show as on order. */
export async function createPurchase(_: PurchaseState, form: FormData): Promise<PurchaseState> {
  const viewer = await requireCompanyType("VENDOR", "purchasing");
  const vendorId = viewer.company.id;
  const id = z.uuid().safeParse(read(form, "id"));
  const supplier = read(form, "supplier").slice(0, 120);
  const supplierEmail = read(form, "supplierEmail").slice(0, 120);
  const expected = day.safeParse(read(form, "expectedDate"));
  const shipping = cents(read(form, "shipping") || "0");
  if (!id.success) return { error: "Reload the page and try again." };
  if (!supplier) return { error: "Enter the supplier." };
  if (!expected.success) return { error: expected.error.issues[0].message };
  if (shipping === null) return { error: "Shipping: enter an amount like 25.00." };

  const products = form.getAll("productId").map(String);
  const quantities = form.getAll("quantity").map(String);
  const costs = form.getAll("unitCost").map(String);
  const wanted: { productId: string; quantity: number; unitCostCents: number }[] = [];
  for (const [i, productId] of products.entries()) {
    if (!productId) continue;
    const quantity = Number(quantities[i]);
    const unitCostCents = cents((costs[i] ?? "").trim() || "0");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) return { error: "Quantities must be whole numbers above zero." };
    if (unitCostCents === null) return { error: "Costs must be amounts like 125.00." };
    wanted.push({ productId, quantity, unitCostCents });
  }
  if (!wanted.length) return { error: "Add at least one product." };

  // Staff tied to a warehouse can only buy for it, whatever the form says.
  const warehouseId = viewer.warehouseId ?? read(form, "warehouseId");
  try {
    await db.$transaction(async (tx) => {
      const warehouse = await tx.warehouse.findFirst({ where: { id: warehouseId, vendorId }, select: { id: true, name: true } });
      if (!warehouse) throw new Refused("Choose a warehouse.");
      const own = await tx.product.findMany({ where: { vendorId, id: { in: wanted.map((w) => w.productId) } } });
      const lines = wanted.map((w) => {
        const product = own.find((p) => p.id === w.productId);
        if (!product) throw new Refused("One of those products no longer exists.");
        return { ...w, modelNumber: product.modelNumber, description: product.description };
      });
      const last = await tx.supplierPurchase.aggregate({ where: { vendorId }, _max: { number: true } });
      const number = (last._max.number ?? 1000) + 1;
      await tx.supplierPurchase.create({
        data: {
          id: id.data,
          vendorId,
          warehouseId: warehouse.id,
          number,
          supplier,
          supplierEmail,
          note: read(form, "note").slice(0, 2000),
          expectedDate: expected.data,
          shippingCents: shipping,
          createdBy: viewer.name,
          lines: { create: lines },
        },
      });
      for (const line of lines) {
        await move(tx, viewer, warehouse, line, {
          onOrder: line.quantity,
          available: 0,
          eta: expected.data,
          type: "SUPPLIER_ORDER",
          note: `Purchase order ${number}`,
        });
      }
    });
  } catch (err) {
    if (err instanceof Refused) return { error: err.message };
    // The same form sent twice: the order already exists.
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
  }
  refresh();
  redirect(`/vendor/purchasing/${id.data}`);
}

const mine = (viewer: Viewer, id: string) => ({ id, vendorId: viewer.company.id, warehouseId: only(viewer) });

/** Receives everything on an open order into its warehouse and opens its bill. */
export async function receivePurchase(_: PurchaseState, form: FormData): Promise<PurchaseState> {
  const viewer = await requireCompanyType("VENDOR", "purchasing");
  const id = read(form, "purchaseId");
  const billDate = day.safeParse(read(form, "billDate"));
  const dueDate = day.safeParse(read(form, "dueDate"));
  if (!billDate.success || !dueDate.success) return { error: "Enter a date." };
  const done = await db.$transaction(async (tx) => {
    const { count } = await tx.supplierPurchase.updateMany({
      where: { ...mine(viewer, id), status: "OPEN" },
      data: {
        status: "RECEIVED",
        receivedAt: new Date(),
        billNumber: read(form, "billNumber").slice(0, 60),
        billDate: billDate.data || businessDay(),
        dueDate: dueDate.data,
      },
    });
    if (!count) return false;
    const order = await tx.supplierPurchase.findUniqueOrThrow({ where: { id }, include: { lines: true, warehouse: true } });
    for (const line of order.lines) {
      await move(tx, viewer, order.warehouse, line, {
        onOrder: -line.quantity,
        available: line.quantity,
        type: "RECEIVE",
        note: `Purchase order ${order.number}`,
      });
    }
    return true;
  });
  if (!done) return { error: "This order was already received or cancelled." };
  refresh();
  return { done: "Received into stock." };
}

export async function cancelPurchase(form: FormData): Promise<void> {
  const viewer = await requireCompanyType("VENDOR", "purchasing");
  const id = read(form, "purchaseId");
  await db.$transaction(async (tx) => {
    const { count } = await tx.supplierPurchase.updateMany({
      where: { ...mine(viewer, id), status: "OPEN" },
      data: { status: "CANCELLED" },
    });
    if (!count) return;
    const order = await tx.supplierPurchase.findUniqueOrThrow({ where: { id }, include: { lines: true, warehouse: true } });
    for (const line of order.lines) {
      await move(tx, viewer, order.warehouse, line, {
        onOrder: -line.quantity,
        available: 0,
        type: "SUPPLIER_CANCELLED",
        note: `Purchase order ${order.number} cancelled`,
      });
    }
  });
  refresh();
}

/** Marks a received order's bill paid, or unpaid again when no date is sent. */
export async function payPurchase(_: PurchaseState, form: FormData): Promise<PurchaseState> {
  const viewer = await requireCompanyType("VENDOR", "purchasing");
  const paidOn = day.safeParse(read(form, "paidOn"));
  const method = read(form, "method");
  if (!paidOn.success) return { error: "Enter the date paid." };
  if (paidOn.data && !PAYMENT_METHODS.includes(method)) return { error: "Choose how it was paid." };
  const { count } = await db.supplierPurchase.updateMany({
    where: { ...mine(viewer, read(form, "purchaseId")), status: "RECEIVED" },
    data: { paidOn: paidOn.data, paymentMethod: paidOn.data ? method : "" },
  });
  if (!count) return { error: "Bill not found." };
  refresh();
  return { done: paidOn.data ? "Marked paid." : "Marked unpaid." };
}
