// Sample logins for local testing only.
import { PrismaClient, type CompanyType } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const db = new PrismaClient();
export const SAMPLE_PASSWORD = "Portal-demo-2026";

const samples: { company: string; type: CompanyType; name: string; email: string }[] = [
  { company: "Portal Admin", type: "ADMIN", name: "Ada Admin", email: "admin@example.com" },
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
      create: { name: s.company, nameKey: s.company.toLowerCase(), type: s.type, status: "APPROVED" },
    });
    await db.user.upsert({
      where: { email: s.email },
      update: {},
      create: { email: s.email, name: s.name, companyId: company.id, passwordHash: await hashPassword(SAMPLE_PASSWORD) },
    });
    console.log(`${s.type.padEnd(6)} ${s.email}  (${s.company})`);
  }
}

main().then(sampleCatalog).finally(() => db.$disconnect());

/** A few products, one approved dealer and one waiting for approval. */
async function sampleCatalog() {
  const id = async (name: string) =>
    (await db.company.findUniqueOrThrow({ where: { nameKey: name.toLowerCase() } })).id;
  const vendorId = await id("Sample Vendor Co");
  for (const [modelNumber, description, listPriceCents] of [
    ["SV-100", "Sample Reach-In Refrigerator", 219900],
    ["SV-200", "Sample Gas Fryer", 89900],
    ["SV-300", "Sample Work Table", 21500],
  ] as const) {
    await db.product.upsert({
      where: { vendorId_modelKey: { vendorId, modelKey: modelNumber.toLowerCase() } },
      update: {},
      create: { vendorId, modelNumber, modelKey: modelNumber.toLowerCase(), description, listPriceCents },
    });
  }
  for (const [dealer, status] of [["North Dealer", "APPROVED"], ["South Dealer", "PENDING"]] as const) {
    const dealerId = await id(dealer);
    await db.connection.upsert({
      where: { vendorId_dealerId: { vendorId, dealerId } },
      update: {},
      create: { vendorId, dealerId, status, decidedAt: status === "APPROVED" ? new Date() : null },
    });
  }
}
