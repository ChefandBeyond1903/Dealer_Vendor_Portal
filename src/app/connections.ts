"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireCompanyType } from "@/lib/dal";

/*
 * Every action re-checks who is calling — a form can be posted by anyone — and
 * takes the caller's company from the session, never from the form.
 */

/** Dealer asks a vendor for access. Asking again after a "no" reopens it. */
export async function requestAccess(form: FormData): Promise<void> {
  const viewer = await requireCompanyType("DEALER", "vendors");
  const vendorId = String(form.get("vendorId") ?? "");
  const vendor = await db.company.findFirst({ where: { id: vendorId, type: "VENDOR", status: "APPROVED" }, select: { id: true } });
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
  const viewer = await requireCompanyType("VENDOR", "dealers");
  const status = z.enum(["APPROVED", "DECLINED"]).parse(form.get("status"));
  // Filtering on vendorId means a vendor can only decide its own requests.
  await db.connection.updateMany({
    where: { id: String(form.get("connectionId") ?? ""), vendorId: viewer.company.id },
    data: {
      status,
      decidedAt: new Date(),
      // Removing a dealer forgets their pricing, so it can't come back unnoticed.
      ...(status === "DECLINED" && { groupId: null, discountBps: null }),
    },
  });
  revalidatePath("/vendor");
}
