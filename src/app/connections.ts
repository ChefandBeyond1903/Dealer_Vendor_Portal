"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireCompanyType } from "@/lib/dal";

/*
 * Every action re-checks who is calling — a form can be posted by anyone — and
 * takes the caller's company from the session, never from the form.
 */

/** Dealer asks a vendor for access. Asking again after a "no" reopens it. */
export async function requestAccess(form: FormData): Promise<void> {
  const viewer = await requireCompanyType("DEALER");
  const vendorId = String(form.get("vendorId") ?? "");
  const vendor = await db.company.findFirst({ where: { id: vendorId, type: "VENDOR" }, select: { id: true } });
  if (!vendor) return;
  const key = { vendorId_dealerId: { vendorId, dealerId: viewer.company.id } };
  const existing = await db.connection.findUnique({ where: key });
  if (!existing) {
    await db.connection.create({ data: { vendorId, dealerId: viewer.company.id } });
  } else if (existing.status === "DECLINED") {
    await db.connection.update({ where: key, data: { status: "PENDING", requestedAt: new Date(), decidedAt: null } });
  }
  revalidatePath("/dealer");
}

/** Vendor approves, declines, or removes (declines) a dealer. */
export async function decideAccess(form: FormData): Promise<void> {
  const viewer = await requireCompanyType("VENDOR");
  const status = z.enum(["APPROVED", "DECLINED"]).parse(form.get("status"));
  // Filtering on vendorId means a vendor can only decide its own requests.
  await db.connection.updateMany({
    where: { id: String(form.get("connectionId") ?? ""), vendorId: viewer.company.id },
    data: { status, decidedAt: new Date() },
  });
  revalidatePath("/vendor");
}

export type ProductState = { error?: string };

const productSchema = z.object({
  sku: z.string().trim().min(1, "Enter a SKU.").max(60),
  name: z.string().trim().min(1, "Enter a product name.").max(200),
  description: z.string().trim().max(1000).default(""),
  price: z
    .string()
    .trim()
    .regex(/^\d{1,7}(\.\d{1,2})?$/, "Enter a price like 199.99."),
});

export async function addProduct(_: ProductState, form: FormData): Promise<ProductState> {
  const viewer = await requireCompanyType("VENDOR");
  const parsed = productSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { price, ...d } = parsed.data;
  try {
    await db.product.create({
      data: { ...d, priceCents: Math.round(Number(price) * 100), vendorId: viewer.company.id },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: "You already have a product with that SKU." };
    }
    throw err;
  }
  revalidatePath("/vendor");
  return {};
}

export async function deleteProduct(form: FormData): Promise<void> {
  const viewer = await requireCompanyType("VENDOR");
  await db.product.deleteMany({
    where: { id: String(form.get("productId") ?? ""), vendorId: viewer.company.id },
  });
  revalidatePath("/vendor");
}
