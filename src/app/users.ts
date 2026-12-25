"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getRolePermissions, requireAdmin } from "@/lib/dal";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { permissionsFor, ROLES, type Role } from "@/lib/permissions";

/* A company admin's own users. Every change is limited to the admin's company. */

export type UserState = { error?: string; done?: string };

const password = z.string().min(10, "Use a password of at least 10 characters.").max(200);
const read = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const asRole = (value: string): Role | null => (Object.hasOwn(ROLES, value) ? (value as Role) : null);

/** The warehouse chosen for someone: null for all, undefined if it isn't this company's. */
async function chosenWarehouse(companyId: string, role: Role, id: string) {
  if (role === "ADMIN" || !id) return null;
  const found = await db.warehouse.findFirst({ where: { id, vendorId: companyId }, select: { id: true } });
  return found?.id;
}

export async function addUser(_: UserState, form: FormData): Promise<UserState> {
  const viewer = await requireAdmin();
  const name = read(form, "name").slice(0, 100);
  const email = z.email().safeParse(read(form, "email").toLowerCase());
  const secret = password.safeParse(String(form.get("password") ?? ""));
  const role = viewer.company.type === "ADMIN" ? "ADMIN" : asRole(read(form, "role"));
  if (!name) return { error: "Enter a name." };
  if (!email.success) return { error: "Enter a valid email address." };
  if (!secret.success) return { error: secret.error.issues[0].message };
  if (!role) return { error: "Choose a role." };
  const warehouseId = await chosenWarehouse(viewer.company.id, role, read(form, "warehouseId"));
  if (warehouseId === undefined) return { error: "Choose a warehouse." };
  try {
    await db.user.create({
      data: {
        name,
        email: email.data,
        companyId: viewer.company.id,
        role,
        warehouseId,
        permissions: (await getRolePermissions(viewer))[role].join(","),
        passwordHash: await hashPassword(secret.data),
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: "That email is already registered." };
    }
    throw err;
  }
  revalidatePath("/users");
  return { done: `${name} can now sign in.` };
}

/** Role, ticked permissions, whether they can sign in, and optionally a new password. */
export async function saveUser(_: UserState, form: FormData): Promise<UserState> {
  const viewer = await requireAdmin();
  const id = read(form, "userId");
  // Admins can't change themselves, so a company always keeps one.
  if (id === viewer.id) return { error: "You can't change your own access." };
  const role = viewer.company.type === "ADMIN" ? "ADMIN" : asRole(read(form, "role"));
  if (!role) return { error: "Choose a role." };
  const allowed = permissionsFor(viewer.company.type)
    .map(([key]) => key)
    .filter((key) => form.has(`can_${key}`));
  const typed = String(form.get("password") ?? "");
  const secret = typed ? password.safeParse(typed) : null;
  if (secret && !secret.success) return { error: secret.error.issues[0].message };
  const active = form.has("active");
  const warehouseId = await chosenWarehouse(viewer.company.id, role, read(form, "warehouseId"));
  if (warehouseId === undefined) return { error: "Choose a warehouse." };

  const { count } = await db.user.updateMany({
    where: { id, companyId: viewer.company.id },
    data: {
      role,
      warehouseId,
      permissions: allowed.join(","),
      active,
      ...(secret ? { passwordHash: await hashPassword(secret.data) } : {}),
    },
  });
  if (!count) return { error: "User not found." };
  // Turning someone off, or changing their password, signs them out.
  if (!active || secret) await db.session.deleteMany({ where: { userId: id } });
  revalidatePath("/users");
  return { done: "Saved." };
}

/** What all managers and all sales people can do. Applies to those already added too. */
export async function saveRoles(_: UserState, form: FormData): Promise<UserState> {
  const viewer = await requireAdmin();
  const ticked = (prefix: string) =>
    permissionsFor(viewer.company.type)
      .map(([key]) => key)
      .filter((key) => form.has(`${prefix}_${key}`))
      .join(",");
  const managers = ticked("MANAGER");
  const sales = ticked("SALES");
  const companyId = viewer.company.id;
  await db.$transaction([
    db.company.update({ where: { id: companyId }, data: { managerPermissions: managers, salesPermissions: sales } }),
    db.user.updateMany({ where: { companyId, role: "MANAGER" }, data: { permissions: managers } }),
    db.user.updateMany({ where: { companyId, role: "SALES" }, data: { permissions: sales } }),
  ]);
  revalidatePath("/users");
  return { done: "Saved." };
}

export async function deleteUser(form: FormData): Promise<void> {
  const viewer = await requireAdmin();
  const id = read(form, "userId");
  if (id !== viewer.id) await db.user.deleteMany({ where: { id, companyId: viewer.company.id } });
  revalidatePath("/users");
}
