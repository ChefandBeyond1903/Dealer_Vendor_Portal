"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getAccount, requireCompanyType } from "@/lib/dal";

/* Company information (by the company) and account access (by an admin). */

export type ProfileState = { error?: string; done?: string; values?: Record<string, string> };

const text = (max: number) => z.string().trim().max(max, "That's too long.").default("");

const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your company name.").max(120),
  contactName: text(100),
  phone: text(40),
  email: z.union([z.literal(""), z.email("Enter a valid email address.")]).default(""),
  address: text(200),
  city: text(80),
  state: text(40),
  zip: text(20),
  website: text(120),
  taxId: text(40),
});

/** Saves the signed-in company's own information. Allowed while waiting too. */
export async function saveProfile(_: ProfileState, form: FormData): Promise<ProfileState> {
  const account = await getAccount();
  if (!account || account.company.type === "ADMIN") redirect("/login");
  const typed = Object.fromEntries([...form].filter(([k, v]) => !k.startsWith("$") && typeof v === "string")) as Record<string, string>;
  const parsed = profileSchema.safeParse(typed);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: typed };
  try {
    await db.company.update({
      where: { id: account.company.id },
      data: { ...parsed.data, nameKey: parsed.data.name.toLowerCase() },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: "Another company already uses that name.", values: typed };
    }
    throw err;
  }
  revalidatePath("/", "layout");
  return { done: "Saved.", values: typed };
}

export async function setAccess(form: FormData): Promise<void> {
  await requireCompanyType("ADMIN");
  const status = z.enum(["APPROVED", "BLOCKED"]).parse(form.get("status"));
  // Admin accounts can't be changed here, so admins can't lock each other out.
  await db.company.updateMany({
    where: { id: String(form.get("companyId") ?? ""), type: { not: "ADMIN" } },
    data: { status },
  });
  revalidatePath("/", "layout");
}
