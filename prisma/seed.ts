// Sample logins for local testing only.
import { PrismaClient, type CompanyType } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const db = new PrismaClient();
export const SAMPLE_PASSWORD = "Portal-demo-2026";

const samples: { company: string; type: CompanyType; name: string; email: string }[] = [
  { company: "Sample Vendor Co", type: "VENDOR", name: "Vera Vendor", email: "vendor@example.com" },
  { company: "North Dealer", type: "DEALER", name: "Nora North", email: "dealer1@example.com" },
  { company: "South Dealer", type: "DEALER", name: "Sam South", email: "dealer2@example.com" },
];

async function main() {
  // These passwords are public in the source code — never create them on a live site.
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to add sample logins in production.");
  for (const s of samples) {
    const company = await db.company.upsert({
      where: { nameKey: s.company.toLowerCase() },
      update: {},
      create: { name: s.company, nameKey: s.company.toLowerCase(), type: s.type },
    });
    await db.user.upsert({
      where: { email: s.email },
      update: {},
      create: { email: s.email, name: s.name, companyId: company.id, passwordHash: await hashPassword(SAMPLE_PASSWORD) },
    });
    console.log(`${s.type.padEnd(6)} ${s.email}  (${s.company})`);
  }
}

main().finally(() => db.$disconnect());
