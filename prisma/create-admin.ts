// Creates an admin login from ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD.
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const db = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  const name = process.env.ADMIN_NAME?.trim() || "Admin";
  if (!email || password.length < 12) throw new Error("Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters.");
  const company = await db.company.upsert({
    where: { nameKey: "portal admin" },
    update: {},
    create: { name: "Portal Admin", nameKey: "portal admin", type: "ADMIN", status: "APPROVED" },
  });
  if (company.type !== "ADMIN") throw new Error('A non-admin company is already called "Portal Admin".');
  await db.user.create({ data: { email, name, companyId: company.id, passwordHash: await hashPassword(password) } });
  console.log(`Admin created: ${email}`);
}

main().finally(() => db.$disconnect());
