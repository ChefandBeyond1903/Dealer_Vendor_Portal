"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, type DocumentKind } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireCompanyType } from "@/lib/dal";
import { can } from "@/lib/permissions";
import { only } from "@/lib/dal";
import { putBack } from "@/lib/inventoryBack";
import { money } from "@/lib/productInput";
import { documentPath, documentTotals, PAYMENT_METHODS } from "@/lib/documents";
import { businessDay, TERMS_DAYS } from "@/lib/terms";

/* A dealer's customers, quotes and invoices. The dealer id comes from the session. */

export type SalesState = { error?: string; done?: string; values?: Record<string, string> };

const typed = (form: FormData) =>
  Object.fromEntries([...form].filter(([k, v]) => !k.startsWith("$") && typeof v === "string")) as Record<string, string>;

const customerSchema = z.object({
  name: z.string().trim().min(1, "Enter the customer's name.").max(120),
  company: z.string().trim().max(120).default(""),
  email: z.union([z.literal(""), z.email("Enter a valid email address.")]).default(""),
  phone: z.string().trim().max(40).default(""),
  address: z.string().trim().max(300).default(""),
});

/** Creates a customer, or updates one when the form carries an id. */
export async function saveCustomer(_: SalesState, form: FormData): Promise<SalesState> {
  const viewer = await requireCompanyType("DEALER", "customers");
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

const percentField = (label: string) =>
  z
    .string()
    .trim()
    .regex(/^(\d{1,2}(\.\d{1,2})?)?$/, `${label}: enter a percentage like 9.75.`)
    .default("")
    .transform((v) => Math.round(Number(v || 0) * 100));

/** "" is zero. */
const optionalAmount = (label: string) =>
  z
    .string()
    .trim()
    .default("")
    .transform((v) => v || "0")
    .pipe(money(label));

const documentSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["QUOTE", "INVOICE"]),
  customerId: z.string().default(""),
  shipAddress: z.string().trim().max(300).default(""),
  invoiceDate: z.union([z.literal(""), z.iso.date("Enter a valid date.")]).default(""),
  terms: z.coerce.number().default(0).refine((n) => TERMS_DAYS.includes(n), "Choose terms from the list."),
  note: z.string().trim().max(1000).default(""),
  tax: percentField("Tax"),
  ccFee: percentField("Card fee"),
  shipping: optionalAmount("Shipping"),
  method: z.string().default(""),
  received: optionalAmount("Amount received"),
});

/** The billing details typed for a customer who isn't on file yet. */
const newCustomer = (form: FormData) =>
  customerSchema.safeParse({
    name: String(form.get("custName") ?? ""),
    company: String(form.get("custCompany") ?? ""),
    email: String(form.get("custEmail") ?? "").trim(),
    phone: String(form.get("custPhone") ?? ""),
    address: String(form.get("custAddress") ?? ""),
  });

export async function createDocument(_: SalesState, form: FormData): Promise<SalesState> {
  const viewer = await requireCompanyType("DEALER", ["quotes","invoices"]);
  const dealerId = viewer.company.id;
  const parsed = documentSchema.safeParse(typed(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (!can(viewer, d.kind === "QUOTE" ? "quotes" : "invoices")) redirect("/no-access");

  const wanted: { ref: string; quantity: number; unitPriceCents: number; discountCents: number }[] = [];
  for (let i = 0; i < 200 && form.has(`line_${i}_ref`); i++) {
    const quantity = String(form.get(`line_${i}_qty`) ?? "").trim();
    const price = money("Price").safeParse(String(form.get(`line_${i}_price`) ?? ""));
    if (!/^\d{1,5}$/.test(quantity) || Number(quantity) < 1) return { error: `Line ${i + 1}: quantity must be 1 or more.` };
    if (!price.success) return { error: `Line ${i + 1}: ${price.error.issues[0].message}` };
    const off = String(form.get(`line_${i}_disc`) ?? "").trim() || "0";
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(off)) return { error: `Line ${i + 1}: check the discount.` };
    const gross = Number(quantity) * price.data;
    // A percentage is of the line; an amount is in dollars.
    const discountCents =
      form.get(`line_${i}_mode`) === "%" ? Math.round((gross * Number(off)) / 100) : Math.round(Number(off) * 100);
    if (discountCents > gross) return { error: `Line ${i + 1}: the discount is more than the line.` };
    wanted.push({ ref: String(form.get(`line_${i}_ref`)), quantity: Number(quantity), unitPriceCents: price.data, discountCents });
  }
  if (!wanted.length) return { error: "Add at least one product." };
  const invoiceDate = d.invoiceDate || businessDay();
  // "Edit" sends the same form for a document that already exists.
  const editing = form.get("mode") === "edit";
  const paid = d.kind === "INVOICE" && !editing ? d.received : 0;
  if (paid && !PAYMENT_METHODS.includes(d.method)) return { error: "Choose how the payment was made." };

  try {
    await db.$transaction(async (tx) => {
      const existing = await tx.document.findUnique({ where: { id: d.id }, include: { lines: true } });
      if (existing && existing.dealerId !== dealerId) throw new Refused("Not found.");
      if (editing && existing?.kind !== d.kind) throw new Refused("Not found.");
      if (!editing && existing) return;
      // Old items go back first, so the new quantities are checked against all of them.
      if (editing) await putBack(tx, dealerId, existing!.lines);
      let customer;
      if (d.customerId) {
        customer = await tx.customer.findFirst({ where: { id: d.customerId, dealerId } });
        if (!customer) throw new Refused("Choose a customer.");
      } else {
        const typed = newCustomer(form);
        if (!typed.success) throw new Refused(typed.error.issues[0].message);
        customer = await tx.customer.create({ data: { ...typed.data, dealerId } });
      }

      // Names and descriptions are read here; only quantity and price are typed.
      const lines = [];
      for (const [position, w] of wanted.entries()) {
        const [source, id] = w.ref.split(":");
        // A line already on the document keeps its product, even one since removed.
        const product =
          source === "line"
            ? existing?.lines.find((l) => l.id === id)
            : source === "own"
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
          discountCents: w.discountCents,
        });
      }
      const totals = documentTotals(lines, d.tax, d.shipping, d.ccFee);
      if (!totals) throw new Refused("This total is too large.");
      if (paid > totals.totalCents) throw new Refused("The amount received is more than the total.");
      const taken = d.kind === "INVOICE" ? await takeFromInventory(tx, dealerId, lines) : [];

      const data = {
          customerId: customer.id,
          customerName: customer.name,
          customerCompany: customer.company,
          customerEmail: customer.email,
          customerPhone: customer.phone,
          customerAddress: customer.address,
          shipAddress: d.shipAddress,
          invoiceDate,
          termsDays: d.kind === "INVOICE" ? d.terms : 0,
          dueDate: d.kind === "INVOICE" ? businessDay(d.terms, invoiceDate) : "",
          note: d.note,
          taxBps: d.tax,
          shippingCents: d.shipping,
          ccFeeBps: d.ccFee,
          ...totals,
      };
      const newLines = { create: lines.map((l, i) => ({ ...l, fromInventory: taken[i] ?? false })) };
      if (editing) {
        await tx.documentLine.deleteMany({ where: { documentId: d.id } });
        await tx.document.update({ where: { id: d.id }, data: { ...data, lines: newLines } });
        return;
      }
      await tx.document.create({
        data: {
          ...data,
          id: d.id,
          dealerId,
          kind: d.kind,
          number: await nextNumber(tx, dealerId, d.kind),
          amountPaidCents: paid,
          payments: paid ? { create: { amountCents: paid, method: d.method, paidOn: invoiceDate } } : undefined,
          lines: newLines,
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
  const viewer = await requireCompanyType("DEALER", "invoices");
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
          customerCompany: quote.customerCompany,
          shipAddress: quote.shipAddress,
          invoiceDate: businessDay(),
          dueDate: businessDay(),
          discountCents: quote.discountCents,
          shippingCents: quote.shippingCents,
          ccFeeBps: quote.ccFeeBps,
          ccFeeCents: quote.ccFeeCents,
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
              discountCents: l.discountCents,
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

/** Records money received against an invoice, never more than is owed. */
/** A vendor's record of money received on one of its own invoices. */
export async function recordVendorPayment(_: SalesState, form: FormData): Promise<SalesState> {
  const viewer = await requireCompanyType("VENDOR", "payments");
  const vendorId = viewer.company.id;
  const orderId = String(form.get("documentId") ?? "");
  const method = String(form.get("method") ?? "");
  const amount = money("Amount").safeParse(String(form.get("amount") ?? ""));
  if (!amount.success) return { error: amount.error.issues[0].message };
  if (!amount.data) return { error: "Enter an amount." };
  if (!PAYMENT_METHODS.includes(method)) return { error: "Choose how the payment was made." };
  const reference = String(form.get("reference") ?? "").trim().slice(0, 100);

  const error = await db.$transaction(async (tx) => {
    const sale = await tx.salesOrder.findFirst({
      where: { purchaseOrderId: orderId, vendorId, invoiceNumber: { not: null }, purchaseOrder: { warehouseId: only(viewer) } },
      include: { purchaseOrder: { select: { subtotalCents: true, freightCents: true } } },
    });
    if (!sale) return "Invoice not found.";
    if (String(form.get("wasPaid")) !== String(sale.amountPaidCents)) return "This invoice changed. Check the balance and try again.";
    const total = sale.purchaseOrder.subtotalCents + (sale.purchaseOrder.freightCents ?? 0);
    if (amount.data > total - sale.amountPaidCents) return "That's more than the balance due.";
    await tx.salesOrder.update({
      where: { id: sale.id },
      data: {
        amountPaidCents: { increment: amount.data },
        payments: { create: { amountCents: amount.data, method, reference, paidOn: businessDay() } },
      },
    });
    return null;
  });
  revalidatePath("/vendor", "layout");
  return error ? { error } : { done: "Payment recorded." };
}

export async function recordPayment(_: SalesState, form: FormData): Promise<SalesState> {
  const viewer = await requireCompanyType("DEALER", "payments");
  const dealerId = viewer.company.id;
  const id = String(form.get("documentId") ?? "");
  const method = String(form.get("method") ?? "");
  const amount = money("Amount").safeParse(String(form.get("amount") ?? ""));
  if (!amount.success) return { error: amount.error.issues[0].message };
  if (!amount.data) return { error: "Enter an amount." };
  if (!PAYMENT_METHODS.includes(method)) return { error: "Choose how the payment was made." };
  const reference = String(form.get("reference") ?? "").trim().slice(0, 100);

  const error = await db.$transaction(async (tx) => {
    const doc = await tx.document.findFirst({ where: { id, dealerId, kind: "INVOICE" } });
    if (!doc) return "Invoice not found.";
    // What the page showed, so a double click can't record it twice.
    if (String(form.get("wasPaid")) !== String(doc.amountPaidCents)) return "This invoice changed. Check the balance and try again.";
    if (amount.data > doc.totalCents - doc.amountPaidCents) return "That's more than the balance due.";
    const { count } = await tx.document.updateMany({
      where: { id, dealerId, amountPaidCents: doc.amountPaidCents },
      data: { amountPaidCents: { increment: amount.data } },
    });
    if (!count) return "This invoice changed. Check the balance and try again.";
    await tx.documentPayment.create({
      data: { documentId: id, amountCents: amount.data, method, reference, paidOn: businessDay() },
    });
    return null;
  });
  revalidatePath("/dealer", "layout");
  return error ? { error } : { done: "Payment recorded." };
}
