import { ItemForm } from "@/components/ItemForms";
import { Portal } from "@/components/Portal";
import { requireCompanyType } from "@/lib/dal";

export default async function NewItemPage() {
  const viewer = await requireCompanyType("DEALER", "inventory");
  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">New product</h2>
        <ItemForm />
      </section>
    </Portal>
  );
}
