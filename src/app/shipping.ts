"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getApprovedCatalog, requireCompanyType } from "@/lib/dal";
import { estimateShipping, type Basis, type Estimate } from "@/lib/shipping";

export type ShippingState = { error?: string; done?: string; values?: Record<string, string> };

const MAX_RATE_ROWS = 20;

/** Dollars to cents, or null if it isn't a price. */
function cents(text: string): number | null {
  const v = text.replace(/^\$/, "").replaceAll(",", "");
  return /^\d{1,7}(\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : null;
}

const units = (text: string) => (/^\d{1,6}$/.test(text) ? Number(text) : null);

/** Replaces the vendor's shipping settings with what's on the form. */
export async function saveShipping(_: ShippingState, form: FormData): Promise<ShippingState> {
  const viewer = await requireCompanyType("VENDOR", "shipping");
  const vendorId = viewer.company.id;
  const values = Object.fromEntries([...form].filter(([k, v]) => !k.startsWith("$") && typeof v === "string")) as Record<string, string>;
  const fail = (error: string) => ({ error, values });
  const basis: Basis = values.basis === "AMOUNT" ? "AMOUNT" : "QUANTITY";
  const level = basis === "AMOUNT" ? cents : units;
  const hint = basis === "AMOUNT" ? "a dollar amount" : "a whole number of units";
  const text = (name: string) => (values[name] ?? "").trim();

  const freeFrom = text("freeFrom") ? level(text("freeFrom")) : null;
  if (text("freeFrom") && !freeFrom) return fail(`Free freight: enter ${hint} above 0.`);

  const rates: { minimum: number; costCents: number }[] = [];
  for (let i = 0; i < MAX_RATE_ROWS; i++) {
    const from = text(`from${i}`);
    const cost = text(`cost${i}`);
    if (!from && !cost) continue;
    const minimum = level(from);
    const costCents = cents(cost);
    if (minimum === null) return fail(`Rate ${i + 1}: "From" needs ${hint}.`);
    if (costCents === null) return fail(`Rate ${i + 1}: enter the shipping charge, like 95.50.`);
    if (rates.some((r) => r.minimum === minimum)) return fail(`Rate ${i + 1}: two rates start at the same level.`);
    rates.push({ minimum, costCents });
  }
  // Without this, a small order would have no rate at all.
  if (rates.length && Math.min(...rates.map((r) => r.minimum)) > (basis === "QUANTITY" ? 1 : 0)) {
    return fail(basis === "QUANTITY" ? "One rate must start at 0 or 1 unit." : "One rate must start at $0.");
  }

  await db.$transaction(async (tx) => {
    await tx.shippingRule.deleteMany({ where: { vendorId } });
    if (freeFrom === null && !rates.length) return;
    await tx.shippingRule.create({ data: { vendorId, basis, freeFrom, rates: { create: rates } } });
  });
  revalidatePath("/vendor/shipping");
  return { done: freeFrom === null && !rates.length ? "Shipping settings cleared." : "Saved.", values };
}

export type EstimateState = { error?: string; estimate?: Estimate };

/**
 * Prices a dealer's quantities on the server. Only quantities come from the
 * browser; products, net cost and rates are read here, for approved dealers.
 */
export async function estimateOrder(_: EstimateState, form: FormData): Promise<EstimateState> {
  const viewer = await requireCompanyType("DEALER", ["purchase_orders","vendors","products"]);
  const vendor = await getApprovedCatalog(viewer, String(form.get("vendorId") ?? ""));
  if (!vendor) return { error: "You no longer have access to this vendor." };

  let quantity = 0;
  let subtotal = 0;
  for (const p of vendor.products) {
    const text = String(form.get(`qty_${p.id}`) ?? "").trim();
    if (!text) continue;
    const n = units(text);
    if (n === null) return { error: `${p.modelNumber}: enter a whole number, 0 or more.` };
    quantity += n;
    subtotal += n * p.netCostCents;
  }
  if (!quantity) return { error: "Enter a quantity for at least one product." };
  return { estimate: estimateShipping(vendor.shippingRule, quantity, subtotal) };
}
