"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCatalogProduct, requireCompanyType } from "@/lib/dal";
import { optionalMoney, productFields } from "@/lib/productInput";

/* A dealer's own inventory. The dealer id always comes from the session. */

export type ItemState = { error?: string; values?: Record<string, string> };

const itemSchema = z.object({
  modelNumber: productFields.modelNumber,
  description: productFields.description,
  sku: productFields.sku,
  category: productFields.category,
  quantity: z
    .string()
    .trim()
    .regex(/^\d{1,7}$/, "Quantity: enter a whole number, 0 or more.")
    .transform(Number),
  costCents: optionalMoney("Cost"),
  priceCents: optionalMoney("Selling price"),
  location: z.string().trim().max(100).default(""),
});

/** Creates an item, or updates it when the form carries an id. */
export async function saveItem(_: ItemState, form: FormData): Promise<ItemState> {
  const viewer = await requireCompanyType("DEALER", "inventory");
  const dealerId = viewer.company.id;
  const typed = Object.fromEntries([...form].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const fail = (error: string) => ({ error, values: typed });
  const parsed = itemSchema.safeParse(typed);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const data = { ...parsed.data, modelKey: parsed.data.modelNumber.toLowerCase() };
  const id = String(form.get("id") ?? "");
  try {
    if (id) {
      const { count } = await db.dealerItem.updateMany({ where: { id, dealerId }, data });
      if (!count) return fail("That product is no longer in your inventory.");
    } else {
      await db.dealerItem.create({ data: { ...data, dealerId } });
    }
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return fail("That model number is already in your inventory.");
    }
    throw err;
  }
  revalidatePath("/dealer", "layout");
  redirect("/dealer/catalog");
}

export async function deleteItem(form: FormData): Promise<void> {
  const viewer = await requireCompanyType("DEALER", "inventory");
  await db.dealerItem.deleteMany({ where: { id: String(form.get("itemId") ?? ""), dealerId: viewer.company.id } });
  revalidatePath("/dealer/inventory");
}

/**
 * The only thing a dealer can change about a vendor's product: what they sell it
 * for. Blank goes back to the list price.
 */
export async function saveSellingPrice(_: ItemState, form: FormData): Promise<ItemState> {
  const viewer = await requireCompanyType("DEALER", "prices");
  const dealerId = viewer.company.id;
  const typed = { priceCents: String(form.get("priceCents") ?? "") };
  const price = optionalMoney("Selling price").safeParse(typed.priceCents);
  if (!price.success) return { error: price.error.issues[0].message, values: typed };
  // Only a product this dealer is allowed to see.
  const product = await getCatalogProduct(viewer, String(form.get("productId") ?? ""));
  if (!product) return { error: "That product is no longer available to you.", values: typed };

  const key = { dealerId, productId: product.id };
  await db.$transaction([
    price.data == null
      ? db.dealerPrice.deleteMany({ where: key })
      : db.dealerPrice.upsert({ where: { dealerId_productId: key }, create: { ...key, priceCents: price.data }, update: { priceCents: price.data } }),
    // Stock of it already on hand sells for the same.
    db.dealerItem.updateMany({ where: { dealerId, modelKey: product.modelNumber.toLowerCase() }, data: { priceCents: price.data } }),
  ]);
  revalidatePath("/dealer", "layout");
  redirect("/dealer/catalog");
}
