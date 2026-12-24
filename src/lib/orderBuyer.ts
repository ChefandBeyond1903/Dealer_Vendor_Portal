import "server-only";
import type { Buyer } from "@/components/OrderBuilder";
import { getCompanyProfile, listCustomers, type Viewer } from "@/lib/dal";
import { businessDay } from "@/lib/terms";

export async function orderBuyer(viewer: Viewer): Promise<Buyer> {
  const [p, customers] = await Promise.all([getCompanyProfile(viewer), listCustomers(viewer)]);
  const town = [p.city, [p.state, p.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return {
    name: p.name,
    address: [p.address, town, p.phone].filter(Boolean).join("\n"),
    createdBy: viewer.name,
    today: businessDay(),
    customers: customers.map((c) => ({ id: c.id, name: c.name, company: c.company, address: c.address, phone: c.phone })),
  };
}
