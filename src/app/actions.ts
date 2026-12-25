"use server";

import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { firstPage } from "@/lib/permissions";
// New companies wait for an admin; nothing but the waiting page is open to them.
import { hashPassword, verifyPassword } from "@/lib/password";
import { createSession, destroySession } from "@/lib/session";

export type FormState = { error?: string; values?: Record<string, string> };

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address."));

const signupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100),
  email,
  password: z.string().min(10, "Use a password of at least 10 characters.").max(200),
  companyName: z.string().trim().min(2, "Enter your company name.").max(120),
  companyType: z.enum(["VENDOR", "DEALER"], "Choose vendor or dealer."),
});

/** What to put back in the form after an error (never the password). */
function keep(form: FormData): Record<string, string> {
  return Object.fromEntries(
    ["name", "email", "companyName", "companyType"].map((k) => [k, String(form.get(k) ?? "")]),
  );
}

// Signing up always creates a NEW company. Joining an existing one by typing its
// name would hand a stranger that company's data.
export async function signup(_: FormState, form: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message, values: keep(form) };
  const d = parsed.data;

  let userId: string;
  try {
    const user = await db.user.create({
      data: {
        name: d.name,
        email: d.email,
        passwordHash: await hashPassword(d.password),
        company: {
          create: { name: d.companyName, nameKey: d.companyName.toLowerCase(), type: d.companyType },
        },
      },
    });
    userId = user.id;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: "That email or company name is already registered.", values: keep(form) };
    }
    throw err;
  }
  await createSession(userId);
  redirect("/pending");
}

// Slows password guessing. Kept in memory, so it is per server instance.
const failures = new Map<string, { count: number; until: number }>();
const MAX_FAILURES = 10;
const LOCK_MS = 15 * 60 * 1000;
// Checked when the email is unknown, so both cases take the same time.
const decoy = hashPassword("decoy-password-never-matches");

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ email, password: z.string().min(1).max(200) }).safeParse(Object.fromEntries(form));
  const wrong = { error: "Wrong email or password.", values: keep(form) };
  if (!parsed.success) return wrong;

  const seen = failures.get(parsed.data.email);
  if (seen && seen.count >= MAX_FAILURES && seen.until > Date.now()) {
    return { error: "Too many attempts. Try again in 15 minutes.", values: keep(form) };
  }

  const user = await db.user.findUnique({
    where: { email: parsed.data.email },
    include: { company: { select: { type: true, status: true } } },
  });
  const ok = await verifyPassword(parsed.data.password, user?.passwordHash ?? (await decoy));
  if (!user || !ok) {
    const count = seen && seen.until > Date.now() ? seen.count + 1 : 1;
    failures.set(parsed.data.email, { count, until: Date.now() + LOCK_MS });
    return wrong;
  }
  failures.delete(parsed.data.email);
  if (!user.active) return { error: "This sign-in has been turned off. Ask your company's admin.", values: keep(form) };
  await createSession(user.id);
  const who = { role: user.role, permissions: user.permissions.split(",") };
  redirect(user.company.status === "APPROVED" ? firstPage(user.company.type, who) : "/pending");
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/login");
}
