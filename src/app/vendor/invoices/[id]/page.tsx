import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteInvoiceButton, EmailModal } from "@/components/InvoiceActions";
import { InvoiceNumberForm } from "@/components/InvoiceNumberForm";
import { InvoiceCard, InvoiceView } from "@/components/InvoiceView";
import { Portal } from "@/components/Portal";
import { PaymentForm } from "@/components/SalesForms";
import { getVendorInvoice, listEmails, requireCompanyType } from "@/lib/dal";
import { emailReady } from "@/lib/email";
import { storeDetails } from "@/lib/store";
import { can } from "@/lib/permissions";
import { formatMoney } from "@/lib/money";
import { termsLabel } from "@/lib/terms";

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export default async function VendorInvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ email?: string }>;
}) {
  const viewer = await requireCompanyType("VENDOR", "invoices");
  const order = await getVendorInvoice(viewer, (await params).id);
  const sale = order?.salesOrder;
  if (!order || !sale?.invoiceNumber) notFound();
  const { dealer } = order;
  const from = storeDetails(order.vendor, order.warehouse);
  const address = [dealer.address, dealer.city, [dealer.state, dealer.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const freight = order.freightCents ?? 0;
  const path = `/vendor/invoices/${order.id}`;
  const emails = await listEmails(viewer, order.id);
  const emailing = !!(await searchParams).email;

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
              <span className="text-zinc-400">From </span>
              <span className="font-medium">{from.name}</span>
              <span className="block text-xs text-zinc-400">
                {[from.address, from.city, [from.state, from.zip].filter(Boolean).join(" "), from.phone, from.email].filter(Boolean).join(", ")}
              </span>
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
            <Link href={`${path}/edit?add=1`} className="btn-secondary">
              + Add items
            </Link>
            <Link href={`${path}/edit`} className="btn-ghost">
              Edit
            </Link>
            <Link href={`${path}/receipt`} className="btn-secondary">
              Print receipt
            </Link>
            <Link href={`${path}?email=1`} scroll={false} className="btn-secondary">
              Email
            </Link>
            {can(viewer, "invoice_delete") && <DeleteInvoiceButton
              id={order.id}
              vendor
              ask={`Delete invoice ${sale.invoiceNumber}? This can't be undone. The order is cancelled and its stock goes back to the warehouse.`}
            />}
            <a href={`/api/orders/${order.id}/invoice`} download className="btn-secondary">
              Download PDF
            </a>
            <Link href={`/vendor/orders/${sale.id}`} className="btn-ghost">
              Sales order
            </Link>
          </>
        }
      >
        <InvoiceCard title="Payments">
          <div className="space-y-2 text-sm">
            {sale.payments.map((p) => (
              <p key={p.id} className="text-zinc-500">
                Paid {formatMoney(p.amountCents)} by {p.method} on {p.paidOn}
                {p.reference && ` (${p.reference})`}
              </p>
            ))}
            {sale.amountPaidCents >= order.subtotalCents + freight ? (
              <p className="font-semibold text-green-700">PAID IN FULL</p>
            ) : (
              <>
                <p className="font-semibold text-amber-700">Balance due {formatMoney(order.subtotalCents + freight - sale.amountPaidCents)}</p>
                {can(viewer, "payments") && (
                  <PaymentForm vendor documentId={order.id} paidCents={sale.amountPaidCents} balanceCents={order.subtotalCents + freight - sale.amountPaidCents} />
                )}
              </>
            )}
          </div>
        </InvoiceCard>
        <InvoiceCard title="Invoice number">
          <InvoiceNumberForm key={sale.invoiceNumber} orderId={order.id} number={sale.invoiceNumber} noDownload />
        </InvoiceCard>
        {emails.length > 0 && (
          <InvoiceCard title="Emails">
            <ul className="space-y-0.5 text-xs text-zinc-600">
              {emails.map((e) => (
                <li key={e.id}>
                  {e.sent ? "Sent" : "Failed to send"} to {e.toEmail} · {day.format(e.createdAt)} · by {e.sentBy}
                </li>
              ))}
            </ul>
          </InvoiceCard>
        )}
      </InvoiceView>
      {emailing && (
        <EmailModal
          id={order.id}
          back={path}
          ready={emailReady()}
          to={dealer.email}
          subject={`Invoice ${sale.invoiceNumber} from ${from.name}`}
          message={`Hello ${dealer.name},\n\nInvoice ${sale.invoiceNumber} for ${formatMoney(order.subtotalCents + freight)} is attached.\n\nThank you,\n${from.name}`}
          pdf={`/api/orders/${order.id}/invoice`}
        />
      )}
    </Portal>
  );
}
