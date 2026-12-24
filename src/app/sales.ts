"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, type DocumentKind } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireCompanyType } from "@/lib/dal";
import { money } from "@/lib/productInput";
import { documentPath, documentTotals } from "@/lib/documents";

/* A dealer's customers, quotes and invoices. The dealer id comes from the session. */

export type SalesState = { error?: string; done?: string; values?: Record<string, string> };

const typed = (form: FormData) =>
  Object.fromEntries([...form].filter(([k, v]) => !k.startsWith("$") && typeof v === "string")) as Record<string, string>;

const customerSchema = z.object({
  name: z.string().trim().min(1, "Enter the customer's name.").max(120),
  email: z.union([z.literal(""), z.email("Enter a valid email address.")]).default(""),
  phone: z.string().trim().max(40).default(""),
  address: z.string().trim().max(300).default(""),
});

/** Creates a customer, or updates one when the form carries an id. */
export async function saveCustomer(_: SalesState, form: FormData): Promise<SalesState> {
  const viewer = await requireCompanyType("DEALER");
  const dealerId = viewer.company.id;
  const parsed = customerSchema.safeParse(typed(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: typed(form) };
  const id = String(form.get("id") ?? "");
  if (id) await db.customer.updateMany({ where: { id, dealerId }, data: parsed.data });
  else await db.customer.create({ data: { ...parsed.data, dealerId } });
  revalidatePath("/dealer", "layout");
  return { done: id ? "Saved." : "Customer added." };
}

class Refused extends Error {}

/** Takes invoice lines out of the dealer's inventory, where the model is in it. */
async function takeFromInventory(
  tx: Prisma.TransactionClient,
  dealerId: string,
  lines: { modelNumber: string; quantity: number }[],
) {
  const taken: boolean[] = [];
  for (const line of lines) {
    const key = { dealerId, modelKey: line.modelNumber.toLowerCase() };
    const item = await tx.dealerItem.findUnique({ where: { dealerId_modelKey: key } });
    if (item) {
      // The check is part of the update, so inventory can't go below zero.
      const { count } = await tx.dealerItem.updateMany({
        where: { id: item.id, quantity: { gte: line.quantity } },
        data: { quantity: { decrement: line.quantity } },
      });
      if (!count) throw new Refused(`Only ${item.quantity} of ${item.modelNumber} in your inventory.`);
    }
    taken.push(!!item);
  }
  return taken;
}

async function nextNumber(tx: Prisma.TransactionClient, dealerId: string, kind: DocumentKind) {
  const last = await tx.document.aggregate({ where: { dealerId, kind }, _max: { number: true } });
  return (last._max.number ?? 1000) + 1;
}

const documentSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["QUOTE", "INVOICE"]),
  customerId: z.string().min(1, "Choose a customer."),
  note: z.string().trim().max(1000).default(""),
  tax: z
    .string()
    .trim()
    .regex(/^(\d{1,2}(\.\d{1,2})?)?$/, "Tax: enter a percentage like 9.75.")
    .transform((v) => Math.round(Number(v || 0) * 100)),
});

export async function createDocument(_: SalesState, form: FormData): Promise<SalesState> {
  const viewer = await requireCompanyType("DEALER");
  const dealerId = viewer.company.id;
  const parsed = documentSchema.safeParse(typed(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  const wanted: { ref: string; quantity: number; unitPriceCents: number }[] = [];
  for (let i = 0; i < 200 && form.has(`line_${i}_ref`); i++) {
    const quantity = String(form.get(`line_${i}_qty`) ?? "").trim();
    const price = money("Price").safeParse(String(form.get(`line_${i}_price`) ?? ""));
    if (!/^\d{1,5}$/.test(quantity) || Number(quantity) < 1) return { error: `Line ${i + 1}: quantity must be 1 or more.` };
    if (!price.success) return { error: `Line ${i + 1}: ${price.error.issues[0].message}` };
    wanted.push({ ref: String(form.get(`line_${i}_ref`)), quantity: Number(quantity), unitPriceCents: price.data });
  }
  if (!wanted.length) return { error: "Add at least one product." };

  try {
    await db.$transaction(async (tx) => {
      const existing = await tx.document.findUnique({ where: { id: d.id }, select: { dealerId: true } });
      if (existing) {
        if (existing.dealerId !== dealerId) throw new Refused("Not found.");
        return;
      }
      const customer = await tx.customer.findFirst({ where: { id: d.customerId, dealerId } });
      if (!customer) throw new Refused("Choose a customer.");

      // Names and descriptions are read here; only quantity and price are typed.
      const lines = [];
      for (const [position, w] of wanted.entries()) {
        const [source, id] = w.ref.split(":");
        const product =
          source === "own"
            ? await tx.dealerItem.findFirst({ where: { id, dealerId } })
            : await tx.product.findFirst({
                where: { id, active: true, vendor: { status: "APPROVED", dealerLinks: { some: { dealerId, status: "APPROVED" } } } },
              });
        if (!product) throw new Refused("A product on this document is no longer available.");
        lines.push({
          position,
          modelNumber: product.modelNumber,
          description: product.description,
          quantity: w.quantity,
          unitPriceCents: w.unitPriceCents,
        });
      }
      const totals = documentTotals(lines, d.tax);
      if (!totals) throw new Refused("This total is too large.");
      const taken = d.kind === "INVOICE" ? await takeFromInventory(tx, dealerId, lines) : [];

      await tx.document.create({
        data: {
          id: d.id,
          dealerId,
          kind: d.kind,
          number: await nextNumber(tx, dealerId, d.kind),
          customerId: customer.id,
          customerName: customer.name,
          customerEmail: customer.email,
          customerPhone: customer.phone,
          customerAddress: customer.address,
          note: d.note,
          taxBps: d.tax,
          ...totals,
          lines: { create: lines.map((l, i) => ({ ...l, fromInventory: taken[i] ?? false })) },
        },
      });
    });
  } catch (err) {
    if (err instanceof Refused) return { error: err.message };
    throw err;
  }
  revalidatePath("/dealer", "layout");
  redirect(documentPath(d.kind, d.id));
}

/** One click: the quote's lines and prices become an invoice, and stock is taken. */
export async function convertQuote(_: SalesState, form: FormData): Promise<SalesState> {
  const viewer = await requireCompanyType("DEALER");
  const dealerId = viewer.company.id;
  const id = String(form.get("quoteId") ?? "");

  let invoiceId: string;
  try {
    invoiceId = await db.$transaction(async (tx) => {
      const quote = await tx.document.findFirst({
        where: { id, dealerId, kind: "QUOTE" },
        include: { lines: { orderBy: { position: "asc" } }, invoice: { select: { id: true } } },
      });
      if (!quote) throw new Refused("Quote not found.");
      if (quote.invoice) return quote.invoice.id;
      const taken = await takeFromInventory(tx, dealerId, quote.lines);
      const invoice = await tx.document.create({
        data: {
          dealerId,
          kind: "INVOICE",
          number: await nextNumber(tx, dealerId, "INVOICE"),
          convertedFromId: quote.id,
          customerId: quote.customerId,
          customerName: quote.customerName,
          customerEmail: quote.customerEmail,
          customerPhone: quote.customerPhone,
          customerAddress: quote.customerAddress,
          note: quote.note,
          subtotalCents: quote.subtotalCents,
          taxBps: quote.taxBps,
          taxCents: quote.taxCents,
          totalCents: quote.totalCents,
          lines: {
            create: quote.lines.map((l, i) => ({
              position: l.position,
              modelNumber: l.modelNumber,
              description: l.description,
              quantity: l.quantity,
              unitPriceCents: l.unitPriceCents,
              fromInventory: taken[i],
            })),
          },
        },
      });
      return invoice.id;
    });
  } catch (err) {
    if (err instanceof Refused) return { error: err.message };
    throw err;
  }
  revalidatePath("/dealer", "layout");
  redirect(documentPath("INVOICE", invoiceId));
}
