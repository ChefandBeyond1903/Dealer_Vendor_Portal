"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { getAccount, requireCompanyType } from "@/lib/dal";
import { PDFDocument } from "pdf-lib";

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
  if (!can(account, "settings")) redirect("/no-access");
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
  await requireCompanyType("ADMIN", null);
  const status = z.enum(["APPROVED", "BLOCKED"]).parse(form.get("status"));
  // Admin accounts can't be changed here, so admins can't lock each other out.
  await db.company.updateMany({
    where: { id: String(form.get("companyId") ?? ""), type: { not: "ADMIN" } },
    data: { status },
  });
  revalidatePath("/", "layout");
}

const invoiceSchema = z.object({
  defaultTax: z
    .string()
    .trim()
    .regex(/^(\d{1,2}(\.\d{1,2})?)?$/, "Tax: enter a percentage like 9.75.")
    .default(""),
  invoiceFinePrint: text(3000),
  quoteFinePrint: text(3000),
  quoteTerms: text(12000),
});

/** What a dealer's quotes and invoices say. */
export async function saveInvoiceSettings(_: ProfileState, form: FormData): Promise<ProfileState> {
  const viewer = await requireCompanyType("DEALER", "settings");
  const typed = Object.fromEntries([...form].filter(([k, v]) => !k.startsWith("$") && typeof v === "string")) as Record<string, string>;
  const parsed = invoiceSchema.safeParse(typed);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: typed };
  const { defaultTax, ...data } = parsed.data;
  await db.company.update({
    where: { id: viewer.company.id },
    data: { ...data, defaultTaxBps: Math.round(Number(defaultTax || 0) * 100) },
  });
  revalidatePath("/", "layout");
  return { done: "Saved.", values: typed };
}

const MAX_LOGO_BYTES = 1024 * 1024;

/** Uploads or removes a dealer's logo. */
export async function saveLogo(_: ProfileState, form: FormData): Promise<ProfileState> {
  const viewer = await requireCompanyType("DEALER", "settings");
  const companyId = viewer.company.id;
  if (form.get("remove")) {
    await db.companyLogo.deleteMany({ where: { companyId } });
    revalidatePath("/settings");
    return { done: "Logo removed." };
  }
  const file = form.get("logo");
  if (!(file instanceof File) || !file.size) return { error: "Choose an image." };
  if (file.size > MAX_LOGO_BYTES) return { error: "The logo must be 1 MB or smaller." };
  const data = new Uint8Array(await file.arrayBuffer());
  const png = data[0] === 0x89 && data[1] === 0x50;
  const jpg = data[0] === 0xff && data[1] === 0xd8;
  // Embed it once now, so a damaged file can't break invoices later.
  try {
    if (!png && !jpg) throw new Error("type");
    const test = await PDFDocument.create();
    await (png ? test.embedPng(data) : test.embedJpg(data));
  } catch {
    return { error: "The logo must be a PNG or JPEG image." };
  }
  const logo = { mime: png ? "image/png" : "image/jpeg", data };
  await db.companyLogo.upsert({ where: { companyId }, create: { companyId, ...logo }, update: logo });
  revalidatePath("/settings");
  return { done: "Logo saved." };
}
