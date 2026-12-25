import Link from "next/link";
import { notFound } from "next/navigation";
import { InvoiceNumberForm } from "@/components/InvoiceNumberForm";
import { InvoiceCard, InvoiceView } from "@/components/InvoiceView";
import { Portal } from "@/components/Portal";
import { getVendorInvoice, requireCompanyType } from "@/lib/dal";
import { formatMoney } from "@/lib/money";
import { termsLabel } from "@/lib/terms";

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export default async function VendorInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireCompanyType("VENDOR");
  const order = await getVendorInvoice(viewer, (await params).id);
  const sale = order?.salesOrder;
  if (!order || !sale?.invoiceNumber) notFound();
  const { dealer } = order;
  const address = [dealer.address, dealer.city, [dealer.state, dealer.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const freight = order.freightCents ?? 0;

  return (
    <Portal viewer={viewer} title="Vendor portal" hidePeople>
      <InvoiceView
        title={`Invoice ${sale.invoiceNumber}`}
        back="/vendor/invoices"
        customer={
          <div className="text-sm">
            <p className="text-zinc-500">
              {day.format(new Date(sale.invoiceDate))} · SO {sale.number} · PO {order.number} · {order.carrier} tracking {order.trackingNumber}
            </p>
            <p className="mt-1">
              <span className="text-zinc-400">Bill to </span>
              <span className="font-medium">{dealer.name}</span>
              {[dealer.email, dealer.phone].filter(Boolean).map((v) => (
                <span key={v} className="text-zinc-400">
                  {" "}
                  · {v}
                </span>
              ))}
              {address && <span className="block text-xs text-zinc-400">{address}</span>}
              {order.shipTo && <span className="block text-xs text-zinc-400">Ship to: {order.shipTo}</span>}
            </p>
            <p className="mt-1">
              <span className="text-zinc-400">Terms {termsLabel(sale.termsDays)} · </span>
              <span className="font-medium">Due {day.format(new Date(sale.dueDate))}</span>
            </p>
          </div>
        }
        lines={order.lines.map((l) => ({ ...l, unitPriceCents: l.unitCostCents, discountCents: 0 }))}
        totals={[
          { label: "Subtotal", value: formatMoney(order.subtotalCents) },
          { label: "Shipping", value: formatMoney(freight) },
        ]}
        totalCents={order.subtotalCents + freight}
        actions={
          <>
            <a href={`/api/orders/${order.id}/invoice`} download className="btn-secondary">
              Download PDF
            </a>
            <Link href={`/vendor/orders/${sale.id}`} className="btn-ghost">
              Sales order
            </Link>
          </>
        }
      >
        <InvoiceCard title="Invoice number">
          <InvoiceNumberForm key={sale.invoiceNumber} orderId={order.id} number={sale.invoiceNumber} noDownload />
        </InvoiceCard>
      </InvoiceView>
    </Portal>
  );
}
