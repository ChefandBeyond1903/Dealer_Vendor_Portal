"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireCompanyType } from "@/lib/dal";
import { BPS } from "@/lib/pricing";
import { TERMS_DAYS } from "@/lib/terms";

/* Vendor pricing changes. Every query is limited to the signed-in vendor. */

export type PricingState = { error?: string; done?: string };

/** "12.5" to 1250. */
const percent = z
  .string()
  .trim()
  .regex(/^\d{1,3}(\.\d{1,2})?$/, "Enter a discount from 0 to 100, like 12.5.")
  .transform((v) => Math.round(Number(v) * 100))
  .pipe(z.number().max(BPS, "A discount can't be more than 100%."));

const groupSchema = z.object({
  name: z.string().trim().min(1, "Enter a group name.").max(80),
  discount: percent,
});

/** Creates a buying group, or updates it when the form carries an id. */
export async function saveGroup(_: PricingState, form: FormData): Promise<PricingState> {
  const viewer = await requireCompanyType("VENDOR", "pricing");
  const parsed = groupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, discount } = parsed.data;
  const data = { name, nameKey: name.toLowerCase(), discountBps: discount };
  const id = String(form.get("id") ?? "");
  try {
    if (id) await db.buyingGroup.updateMany({ where: { id, vendorId: viewer.company.id }, data });
    else await db.buyingGroup.create({ data: { ...data, vendorId: viewer.company.id } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: "You already have a group with that name." };
    }
    throw err;
  }
  revalidatePath("/vendor/pricing");
  return { done: id ? "Saved." : "Group added." };
}

/** Dealers in the group stay approved and fall back to their own discount or none. */
export async function deleteGroup(form: FormData): Promise<void> {
  const viewer = await requireCompanyType("VENDOR", "pricing");
  await db.buyingGroup.deleteMany({ where: { id: String(form.get("groupId") ?? ""), vendorId: viewer.company.id } });
  revalidatePath("/vendor/pricing");
}

/** Sets an approved dealer's group, own discount and payment terms. */
export async function saveDealerPricing(_: PricingState, form: FormData): Promise<PricingState> {
  const viewer = await requireCompanyType("VENDOR", "pricing");
  const vendorId = viewer.company.id;
  const own = String(form.get("discount") ?? "").trim();
  const parsed = own === "" ? null : percent.safeParse(own);
  if (parsed && !parsed.success) return { error: parsed.error.issues[0].message };

  const groupId = String(form.get("groupId") ?? "") || null;
  if (groupId && !(await db.buyingGroup.findFirst({ where: { id: groupId, vendorId }, select: { id: true } }))) {
    return { error: "That group no longer exists." };
  }
  const terms = String(form.get("terms") ?? "");
  if (terms && !TERMS_DAYS.includes(Number(terms))) return { error: "Choose payment terms from the list." };

  const { count } = await db.connection.updateMany({
    where: { id: String(form.get("connectionId") ?? ""), vendorId, status: "APPROVED" },
    data: { groupId, discountBps: parsed ? parsed.data : null, ...(terms && { termsDays: Number(terms) }) },
  });
  revalidatePath("/vendor", "layout");
  return count ? { done: "Saved." } : { error: "That dealer is no longer approved." };
}
