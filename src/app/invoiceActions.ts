"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { putBack } from "@/lib/inventoryBack";
import { syncBillExpenses } from "@/lib/billBooks";
import { billTotal } from "@/lib/billMath";
import { getDocument, getViewer, getVendorInvoice, getInvoiceSettings, getOwnLogo, requireCompanyType } from "@/lib/dal";
import { db } from "@/lib/db";
import { documentPdf } from "@/lib/documentPdf";
import { documentName } from "@/lib/documents";
import { emailReady, sendEmail } from "@/lib/email";
import { can } from "@/lib/permissions";
import { storeDetails } from "@/lib/store";
import { only } from "@/lib/dal";
import { formatMoney } from "@/lib/money";
import { money } from "@/lib/productInput";
import { vendorInvoicePdf } from "@/lib/vendorInvoicePdf";

export type ActionState = { error?: string; done?: string };

class Refused extends Error {}
const read = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** Deletes the dealer's own quote or invoice. An invoice's items go back into inventory. */
export async function deleteDocument(form: FormData): Promise<void> {
  const viewer = await requireCompanyType("DEALER", "invoice_delete");
  const dealerId = viewer.company.id;
  const id = read(form, "id");
  const kind = await db.$transaction(async (tx) => {
    const doc = await tx.document.findFirst({ where: { id, dealerId }, include: { lines: true } });
    if (!doc) return null;
    await putBack(tx, dealerId, doc.lines);
    await tx.document.delete({ where: { id } });
    return doc.kind;
  });
  revalidatePath("/dealer", "layout");
  redirect(kind === "QUOTE" ? "/dealer/quotes" : "/dealer/invoices");
}

const DAILY_EMAILS = 50;

/** Emails a quote or invoice with its PDF attached. */
export async function emailInvoice(_: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await getViewer();
  if (!viewer || viewer.company.status !== "APPROVED") redirect("/login");
  if (!emailReady()) return { error: "Sending from the portal isn't set up yet." };
  const to = z.email().safeParse(read(form, "to"));
  if (!to.success) return { error: "Enter a valid email address." };
  const subject = read(form, "subject").slice(0, 200);
  const message = read(form, "message").slice(0, 3000);
  if (!subject || !message) return { error: "Enter a subject and a message." };

  // The document is looked up as this company's own, whatever id was sent.
  const ref = read(form, "id");
  if (!can(viewer, "invoices", "quotes")) redirect("/no-access");
  let file: { name: string; data: Uint8Array };
  // A vendor invoice goes out in its warehouse's name.
  let from: { name: string; email?: string } | null = null;
  if (viewer.company.type === "DEALER") {
    const doc = await getDocument(viewer, ref);
    if (!doc || !can(viewer, doc.kind === "QUOTE" ? "quotes" : "invoices")) return { error: "Not found." };
    const data = await documentPdf(doc, await getInvoiceSettings(viewer), await getOwnLogo(viewer));
    file = { name: `${documentName(doc).replace(" ", "-")}.pdf`, data };
  } else {
    const order = can(viewer, "invoices") ? await getVendorInvoice(viewer, ref) : null;
    if (!order?.salesOrder?.invoiceNumber) return { error: "Not found." };
    file = { name: `Invoice-${order.salesOrder.invoiceNumber.replace(/[^A-Za-z0-9._-]/g, "_")}.pdf`, data: await vendorInvoicePdf(order) };
    from = storeDetails(order.vendor, order.warehouse);
  }

  const since = new Date(Date.now() - 86_400_000);
  if ((await db.emailLog.count({ where: { companyId: viewer.company.id, createdAt: { gte: since } } })) >= DAILY_EMAILS) {
    return { error: `You can send ${DAILY_EMAILS} emails a day. Try again tomorrow.` };
  }
  const company = await db.company.findUniqueOrThrow({ where: { id: viewer.company.id }, select: { name: true, email: true } });
  const sent = await sendEmail({ fromName: from?.name ?? company.name, replyTo: from?.email || company.email, to: to.data, subject, text: message, file });
  await db.emailLog.create({ data: { companyId: viewer.company.id, ref, toEmail: to.data, sent, sentBy: viewer.name } });
  revalidatePath(viewer.company.type === "DEALER" ? "/dealer" : "/vendor", "layout");
  return sent ? { done: `Sent to ${to.data}.` } : { error: "The email could not be sent." };
}

/** Moves stock for a change to a shipped order: positive `more` takes it from the warehouse. */
async function moveStock(
  tx: Prisma.TransactionClient,
  order: { vendorId: string; warehouseId: string; warehouse: { name: string } },
  line: { productId: string | null; modelNumber: string },
  more: number,
  userName: string,
  note: string,
) {
  if (!line.productId || !more) return;
  const key = { productId: line.productId, warehouseId: order.warehouseId };
  if (more > 0) {
    const { count } = await tx.stock.updateMany({ where: { ...key, available: { gte: more } }, data: { available: { decrement: more } } });
    if (!count) throw new Refused(`Not enough ${line.modelNumber} available in ${order.warehouse.name}.`);
  } else {
    await tx.stock.upsert({ where: { productId_warehouseId: key }, update: { available: { increment: -more } }, create: { ...key, available: -more } });
  }
  const now = await tx.stock.findUniqueOrThrow({ where: { productId_warehouseId: key } });
  await tx.stockChange.create({
    data: {
      ...key,
      vendorId: order.vendorId,
      modelNumber: line.modelNumber,
      warehouseName: order.warehouse.name,
      userName,
      type: more > 0 ? "ORDER" : "ORDER_CANCELLED",
      availableBefore: now.available + more,
      availableAfter: now.available,
      onOrderBefore: now.onOrder,
      onOrderAfter: now.onOrder,
      etaBefore: now.eta,
      etaAfter: now.eta,
      note,
    },
  });
}

const shipped = (tx: Prisma.TransactionClient, id: string, vendorId: string, warehouseId?: string) =>
  tx.purchaseOrder.findFirst({
    where: { id, vendorId, warehouseId, status: "SHIPPED" },
    include: { lines: true, warehouse: true, salesOrder: true, bill: true, vendor: { select: { name: true } } },
  });

/**
 * Changes a vendor's invoice. Stock follows the quantities. The dealer's bill
 * follows too while it is unpaid and unreceived; otherwise it only records the
 * new billed amount. The vendor is never told which.
 */
export async function editVendorInvoice(_: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireCompanyType("VENDOR", "invoices");
  const vendorId = viewer.company.id;
  const id = read(form, "orderId");

  const whole = (value: string) => {
    if (!/^\d{1,5}$/.test(value)) throw new Refused("Quantities must be whole numbers from 0 to 99999.");
    return Number(value);
  };
  const dollars = (value: string, label: string) => {
    const parsed = money(label).safeParse(value || "0");
    if (!parsed.success) throw new Refused(parsed.error.issues[0].message);
    return parsed.data;
  };

  try {
    await db.$transaction(async (tx) => {
      const order = await shipped(tx, id, vendorId, only(viewer));
      if (!order?.salesOrder?.invoiceNumber) throw new Refused("Invoice not found.");
      const note = `Invoice ${order.salesOrder.invoiceNumber} changed`;

      const lines = [];
      for (const line of order.lines) {
        const quantity = form.has(`line_${line.id}_qty`) ? whole(read(form, `line_${line.id}_qty`)) : line.quantity;
        const unitCostCents = form.has(`line_${line.id}_price`) ? dollars(read(form, `line_${line.id}_price`), "Price") : line.unitCostCents;
        await moveStock(tx, order, line, quantity - line.quantity, viewer.name, note);
        if (!quantity) continue;
        const { productId, modelNumber, description, customerProject } = line;
        lines.push({ productId, modelNumber, description, customerProject, quantity, unitCostCents });
      }
      for (let i = 0; i < 20; i++) {
        const productId = read(form, `add_${i}_product`);
        if (!productId) continue;
        const product = await tx.product.findFirst({ where: { id: productId, vendorId, active: true } });
        if (!product) throw new Refused("A product you added is no longer available.");
        if (lines.some((l) => l.productId === productId)) throw new Refused(`${product.modelNumber} is already on the invoice. Change its quantity.`);
        const quantity = whole(read(form, `add_${i}_qty`) || "1");
        if (!quantity) continue;
        const typed = read(form, `add_${i}_price`);
        const added = { productId, modelNumber: product.modelNumber, description: product.description, customerProject: "" };
        await moveStock(tx, order, added, quantity, viewer.name, note);
        lines.push({ ...added, quantity, unitCostCents: typed ? dollars(typed, "Price") : product.listPriceCents });
      }
      if (!lines.length) throw new Refused("An invoice needs at least one item. Delete it instead.");

      const freightCents = form.has("shipping") ? dollars(read(form, "shipping"), "Shipping") : (order.freightCents ?? 0);
      const subtotalCents = lines.reduce((sum, l) => sum + l.quantity * l.unitCostCents, 0);
      if (subtotalCents + freightCents > 2_000_000_000) throw new Refused("This total is too large.");
      await tx.purchaseOrderLine.deleteMany({ where: { orderId: id } });
      await tx.purchaseOrder.update({ where: { id }, data: { subtotalCents, freightCents, lines: { create: lines } } });

      const bill = order.bill;
      if (!bill) return;
      if (bill.status !== "OPEN" || order.receivedAt) {
        await tx.bill.update({ where: { id: bill.id }, data: { vendorAmountCents: subtotalCents + freightCents } });
        return;
      }
      const fees = { ...bill, shippingCents: freightCents };
      await tx.billLine.deleteMany({ where: { billId: bill.id } });
      const saved = await tx.bill.update({
        where: { id: bill.id },
        data: {
          shippingCents: freightCents,
          vendorAmountCents: subtotalCents + freightCents,
          amountCents: Math.max(0, billTotal(subtotalCents, fees)),
          lines: {
            create: lines.map((l) => ({
              modelNumber: l.modelNumber, description: l.description, quantity: l.quantity, unitCostCents: l.unitCostCents,
            })),
          },
        },
      });
      await syncBillExpenses(tx, saved, order.vendor.name);
    });
  } catch (err) {
    if (err instanceof Refused) return { error: err.message };
    throw err;
  }
  revalidatePath("/vendor", "layout");
  revalidatePath("/dealer", "layout");
  redirect(`/vendor/invoices/${id}`);
}

/** Removes a vendor's invoice: the order is cancelled and its stock goes back. */
export async function deleteVendorInvoice(form: FormData): Promise<void> {
  const viewer = await requireCompanyType("VENDOR", "invoice_delete");
  const vendorId = viewer.company.id;
  const id = read(form, "orderId");
  await db.$transaction(async (tx) => {
    const order = await shipped(tx, id, vendorId, only(viewer));
    if (!order?.salesOrder) return;
    for (const line of order.lines) {
      await moveStock(tx, order, line, -line.quantity, viewer.name, `Invoice ${order.salesOrder.invoiceNumber} deleted`);
    }
    await tx.purchaseOrder.update({
      where: { id },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancelledBy: viewer.company.name },
    });
    await tx.salesOrder.update({
      where: { id: order.salesOrder.id },
      data: { invoiceNumber: null, amountPaidCents: 0, payments: { deleteMany: {} } },
    });
    const bill = order.bill;
    if (!bill) return;
    // A bill the dealer has paid or received stays in their books, marked as billed $0.
    if (bill.status === "OPEN" && !order.receivedAt) await tx.bill.delete({ where: { id: bill.id } });
    else await tx.bill.update({ where: { id: bill.id }, data: { vendorAmountCents: 0, memo: `${bill.memo}\nThe vendor deleted this invoice (${formatMoney(bill.vendorAmountCents)}).`.trim() } });
  });
  revalidatePath("/vendor", "layout");
  revalidatePath("/dealer", "layout");
  redirect("/vendor/invoices");
}
