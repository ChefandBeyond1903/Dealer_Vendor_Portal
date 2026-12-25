"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireCompanyType } from "@/lib/dal";
import { MAX_SPEC_SHEET_BYTES, productSchema } from "@/lib/productInput";
import { readProductCsv } from "@/lib/productImport";

/* Vendor product changes. The vendor id always comes from the session. */

export type ProductState = { error?: string; values?: Record<string, string> };

/** Creates a product, or updates it when the form carries an id. */
export async function saveProduct(_: ProductState, form: FormData): Promise<ProductState> {
  const viewer = await requireCompanyType("VENDOR", "products");
  const vendorId = viewer.company.id;
  const id = String(form.get("id") ?? "");
  const typed = Object.fromEntries([...form].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const fail = (error: string) => ({ error, values: typed });

  const parsed = productSchema.safeParse(typed);
  if (!parsed.success) return fail(parsed.error.issues[0].message);

  const file = form.get("specSheet");
  let sheet: { fileName: string; data: Uint8Array<ArrayBuffer> } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_SPEC_SHEET_BYTES) return fail("The spec sheet must be 10 MB or smaller.");
    const data = new Uint8Array(await file.arrayBuffer());
    // Check the contents, not the name: only a real PDF is stored.
    if (new TextDecoder().decode(data.subarray(0, 5)) !== "%PDF-") return fail("The spec sheet must be a PDF file.");
    sheet = { fileName: file.name.slice(-150), data };
  }

  const data = { ...parsed.data, modelKey: parsed.data.modelNumber.toLowerCase(), active: form.get("active") === "on" };
  try {
    if (id) {
      const own = await db.product.findFirst({ where: { id, vendorId }, select: { id: true } });
      if (!own) return fail("That product no longer exists.");
      await db.product.update({
        where: { id: own.id },
        data: {
          ...data,
          specSheet: sheet
            ? { upsert: { create: sheet, update: sheet } }
            : undefined,
        },
      });
      if (!sheet && form.get("removeSpecSheet") === "on") {
        await db.specSheet.deleteMany({ where: { productId: own.id } });
      }
    } else {
      await db.product.create({ data: { ...data, vendorId, specSheet: sheet ? { create: sheet } : undefined } });
    }
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return fail("You already have a product with that model number.");
    }
    throw err;
  }
  revalidatePath("/vendor/products");
  redirect("/vendor/products");
}

export async function deleteProduct(_: ProductState, form: FormData): Promise<ProductState> {
  const viewer = await requireCompanyType("VENDOR", "products");
  const id = String(form.get("productId") ?? "");
  const error = await db.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { id, vendorId: viewer.company.id },
      include: { stock: { include: { warehouse: { select: { name: true } } } } },
    });
    if (!product) return;
    // Its stock has to stay returnable while an order could still be cancelled.
    if (await tx.purchaseOrderLine.findFirst({ where: { productId: product.id, order: { status: "SENT" } } })) {
      return "It's on an open order. Ship or cancel that first, or make the product inactive.";
    }
    // Deleting throws stock away, so that goes in the history too.
    for (const s of product.stock) {
      if (!s.available && !s.onOrder) continue;
      await tx.stockChange.create({
        data: {
          vendorId: viewer.company.id,
          productId: product.id,
          warehouseId: s.warehouseId,
          modelNumber: product.modelNumber,
          warehouseName: s.warehouse.name,
          userName: viewer.name,
          type: "PRODUCT_DELETED",
          availableBefore: s.available,
          availableAfter: 0,
          onOrderBefore: s.onOrder,
          onOrderAfter: 0,
          etaBefore: s.eta,
        },
      });
    }
    await tx.product.delete({ where: { id: product.id } });
  });
  revalidatePath("/vendor/products");
  return error ? { error } : {};
}

export type ImportState = { errors?: string[]; done?: string };

/** All or nothing: any bad row means nothing is saved. */
export async function importProducts(_: ImportState, form: FormData): Promise<ImportState> {
  const viewer = await requireCompanyType("VENDOR", "products");
  const vendorId = viewer.company.id;
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { errors: ["Choose a CSV file."] };
  if (file.size > 2 * 1024 * 1024) return { errors: ["The CSV file must be 2 MB or smaller."] };

  const { rows, errors } = readProductCsv(await file.text());
  const existing = new Set(
    (await db.product.findMany({ where: { vendorId }, select: { modelKey: true } })).map((p) => p.modelKey),
  );
  for (const { line, values } of rows) {
    if (!values.modelNumber || existing.has(values.modelNumber.toLowerCase())) continue;
    if (values.description === undefined || values.listPriceCents === undefined) {
      errors.push(`Row ${line}: a new product needs a description and a list price.`);
    }
  }
  if (errors.length) return { errors: errors.slice(0, 20) };

  let added = 0;
  await db.$transaction(
    async (tx) => {
      for (const { values } of rows) {
        const modelKey = values.modelNumber.toLowerCase();
        if (existing.has(modelKey)) {
          await tx.product.update({ where: { vendorId_modelKey: { vendorId, modelKey } }, data: values });
        } else {
          await tx.product.create({
            data: { ...values, description: values.description!, listPriceCents: values.listPriceCents!, vendorId, modelKey },
          });
          added++;
        }
      }
    },
    { timeout: 60_000 },
  );
  revalidatePath("/vendor/products");
  return { done: `Imported: ${added} added, ${rows.length - added} updated.` };
}
