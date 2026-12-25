import { Portal } from "@/components/Portal";
import { CustomerForm } from "@/components/SalesForms";
import { listCustomers, requireCompanyType } from "@/lib/dal";

const card = "rounded-lg border border-zinc-200 bg-white p-4";

export default async function CustomersPage() {
  const viewer = await requireCompanyType("DEALER", "customers");
  const customers = await listCustomers(viewer);
  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <section className={card}>
        <h2 className="mb-2 font-semibold">Add a customer</h2>
        <CustomerForm />
      </section>
      <section className={card}>
        <h2 className="mb-2 font-semibold">Your customers</h2>
        {customers.length === 0 && <p className="text-sm text-zinc-500">No customers yet.</p>}
        <ul className="divide-y divide-zinc-100">
          {customers.map((c) => (
            <li key={c.id} className="py-3">
              <CustomerForm customer={c} />
            </li>
          ))}
        </ul>
      </section>
    </Portal>
  );
}
