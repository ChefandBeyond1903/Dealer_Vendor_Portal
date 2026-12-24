import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderBuilder } from "@/components/OrderBuilder";
import { Portal } from "@/components/Portal";
import { getOrderForm, requireCompanyType } from "@/lib/dal";

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ vendor?: string; warehouse?: string }> }) {
  const viewer = await requireCompanyType("DEALER");
  const { vendor, warehouse } = await searchParams;
  const form = typeof vendor === "string" ? await getOrderForm(viewer, vendor) : null;
  if (!form) notFound();
  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <Link href="/dealer/orders" className="text-sm text-indigo-600 underline">
        ← All orders
      </Link>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">New order to {form.vendorName}</h2>
        {form.warehouses.length === 0 ? (
          <p className="text-sm text-zinc-500">This vendor has no warehouses yet, so nothing can be ordered.</p>
        ) : (
          <OrderBuilder
            id={randomUUID()}
            {...form}
            initial={{ warehouseId: form.warehouses.find((w) => w.id === warehouse)?.id ?? "", note: "", quantities: {} }}
          />
        )}
      </section>
    </Portal>
  );
}
