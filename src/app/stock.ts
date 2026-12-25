"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireCompanyType, type Viewer } from "@/lib/dal";

/*
 * Every stock change goes through here (or deleteProduct) and writes its history
 * row in the same transaction, so neither can happen without the other.
 */

export type StockState = { error?: string; done?: string };

const warehouseSchema = z.object({
  name: z.string().trim().min(1, "Enter a warehouse name.").max(80),
  city: z.string().trim().max(80).default(""),
  state: z.string().trim().max(40).default(""),
  zip: z.string().trim().max(20).default(""),
  phone: z.string().trim().max(40).default(""),
  fax: z.string().trim().max(40).default(""),
  email: z.union([z.literal(""), z.email("Enter a valid email address.")]).default(""),
  address: z.string().trim().max(200).default(""),
});

/** Creates a warehouse, or renames it when the form carries an id. */
export async function saveWarehouse(_: StockState, form: FormData): Promise<StockState> {
  const viewer = await requireCompanyType("VENDOR", "stock");
  if (viewer.warehouseId) return { error: "Only someone with access to all warehouses can add or change them." };
  const parsed = warehouseSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const data = { ...parsed.data, nameKey: parsed.data.name.toLowerCase() };
  const id = String(form.get("id") ?? "");
  try {
    if (id) await db.warehouse.updateMany({ where: { id, vendorId: viewer.company.id }, data });
    else await db.warehouse.create({ data: { ...data, vendorId: viewer.company.id } });
  } catch (err) {
    if (isDuplicate(err)) return { error: "You already have a warehouse with that name." };
    throw err;
  }
  revalidatePath("/vendor/warehouses");
  return { done: id ? "Saved." : "Warehouse added." };
}

const isDuplicate = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

const count = (label: string) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,7}$/, `${label}: enter a whole number, 0 or more.`)
    .transform(Number);

const stockSchema = z.object({
  productId: z.string(),
  warehouseId: z.string(),
  available: count("Available"),
  onOrder: count("On order"),
  eta: z.union([z.literal(""), z.iso.date("Enter a valid arrival date.")]).default(""),
  note: z.string().trim().max(200).default(""),
  // What the page showed when it was opened.
  wasAvailable: count("Available"),
  wasOnOrder: count("On order"),
  wasEta: z.string().default(""),
});

/** The product and warehouse, only if both belong to this vendor. */
async function ownPair(tx: Prisma.TransactionClient, viewer: Viewer, productId: string, warehouseId: string) {
  const vendorId = viewer.company.id;
  if (viewer.warehouseId && warehouseId !== viewer.warehouseId) return null;
  const product = await tx.product.findFirst({ where: { id: productId, vendorId }, select: { modelNumber: true } });
  const warehouse = await tx.warehouse.findFirst({ where: { id: warehouseId, vendorId }, select: { name: true } });
  if (!product || !warehouse) return null;
  return {
    vendorId,
    productId,
    warehouseId,
    modelNumber: product.modelNumber,
    warehouseName: warehouse.name,
    userName: viewer.name,
  };
}

const CHANGED = "This stock changed after you opened the page. Check the new numbers and try again.";

function refresh(productId: string) {
  revalidatePath(`/vendor/products/${productId}/stock`);
  revalidatePath("/vendor/products");
}

/** Sets the quantities and arrival date for one product in one warehouse. */
export async function setStock(_: StockState, form: FormData): Promise<StockState> {
  const viewer = await requireCompanyType("VENDOR", "stock");
  const parsed = stockSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  // An arrival date only means something while something is on order.
  const eta = d.onOrder > 0 && d.eta ? d.eta : null;
  const was = { available: d.wasAvailable, onOrder: d.wasOnOrder, eta: d.wasEta || null };

  let result: StockState;
  try {
    result = await db.$transaction(async (tx) => {
      const pair = await ownPair(tx, viewer, d.productId, d.warehouseId);
      if (!pair) return { error: "That product or warehouse no longer exists." };
      const key = { productId: d.productId, warehouseId: d.warehouseId };
      const current = await tx.stock.findUnique({ where: { productId_warehouseId: key } });
      const before = current ?? { available: 0, onOrder: 0, eta: null };
      if (before.available !== was.available || before.onOrder !== was.onOrder || before.eta !== was.eta) {
        return { error: CHANGED };
      }
      if (before.available === d.available && before.onOrder === d.onOrder && before.eta === eta) {
        return { done: "Nothing changed." };
      }
      const next = { available: d.available, onOrder: d.onOrder, eta };
      if (current) {
        // Matching the old values again means two saves at once can't both win.
        const { count: updated } = await tx.stock.updateMany({ where: { ...key, ...was }, data: next });
        if (!updated) return { error: CHANGED };
      } else {
        await tx.stock.create({ data: { ...key, ...next } });
      }
      await tx.stockChange.create({
        data: {
          ...pair,
          type: "UPDATE",
          availableBefore: before.available,
          availableAfter: d.available,
          onOrderBefore: before.onOrder,
          onOrderAfter: d.onOrder,
          etaBefore: before.eta,
          etaAfter: eta,
          note: d.note,
        },
      });
      return { done: "Saved." };
    });
  } catch (err) {
    if (!isDuplicate(err)) throw err;
    result = { error: CHANGED };
  }
  refresh(d.productId);
  return result;
}

const receiveSchema = z.object({
  productId: z.string(),
  warehouseId: z.string(),
  quantity: count("Quantity").pipe(z.number().min(1, "Receive at least 1.")),
  note: z.string().trim().max(200).default(""),
});

/** Moves a quantity from on order to available. */
export async function receiveStock(_: StockState, form: FormData): Promise<StockState> {
  const viewer = await requireCompanyType("VENDOR", "stock");
  const parsed = receiveSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { productId, warehouseId, quantity, note } = parsed.data;

  const result = await db.$transaction(async (tx): Promise<StockState> => {
    const pair = await ownPair(tx, viewer, productId, warehouseId);
    if (!pair) return { error: "That product or warehouse no longer exists." };
    // The condition is part of the update, so a double click can't receive twice.
    const { count: moved } = await tx.stock.updateMany({
      where: { productId, warehouseId, onOrder: { gte: quantity } },
      data: { available: { increment: quantity }, onOrder: { decrement: quantity } },
    });
    if (!moved) return { error: "You can't receive more than is on order." };
    const now = await tx.stock.findUniqueOrThrow({ where: { productId_warehouseId: { productId, warehouseId } } });
    const eta = now.onOrder > 0 ? now.eta : null;
    if (eta !== now.eta) await tx.stock.update({ where: { id: now.id }, data: { eta } });
    await tx.stockChange.create({
      data: {
        ...pair,
        type: "RECEIVE",
        availableBefore: now.available - quantity,
        availableAfter: now.available,
        onOrderBefore: now.onOrder + quantity,
        onOrderAfter: now.onOrder,
        etaBefore: now.eta,
        etaAfter: eta,
        note,
      },
    });
    return { done: `Received ${quantity}.` };
  });
  refresh(productId);
  return result;
}
