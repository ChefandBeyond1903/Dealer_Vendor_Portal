import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Portal } from "@/components/Portal";
import { DocumentBuilder } from "@/components/DocumentBuilder";
import { DocumentTable } from "@/components/DocumentTable";
import { InvoiceCard, InvoiceView } from "@/components/InvoiceView";
import { ConvertButton, PaymentForm } from "@/components/SalesForms";
import { DeleteInvoiceButton, EmailModal } from "@/components/InvoiceActions";
import { STATUS_LABEL } from "@/components/OrderDetails";
import { Receipt } from "@/components/Receipt";
import { emailReady } from "@/lib/email";
import { can } from "@/lib/permissions";
import { getDocument, getInvoiceOrders, getInvoiceSettings, listCustomers, listEmails, listDocuments, listSellable, requireCompanyType } from "@/lib/dal";
import { documentName, documentPath, lineNet } from "@/lib/documents";
import { businessDay, termsLabel } from "@/lib/terms";
import { formatMoney } from "@/lib/money";

/* The list, new and view pages, shared by quotes and invoices. */

type Kind = "QUOTE" | "INVOICE";

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Chicago" });
const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" });
const listPath = (kind: Kind) => (kind === "QUOTE" ? "/dealer/quotes" : "/dealer/invoices");

export async function DocumentList({ kind }: { kind: Kind }) {
  const viewer = await requireCompanyType("DEALER", kind === "QUOTE" ? "quotes" : "invoices");
  const docs = await listDocuments(viewer, kind);
  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <DocumentTable
        kind={kind}
        today={businessDay()}
        rows={docs.map((d) => ({
          id: d.id,
          number: d.number,
          date: d.invoiceDate || isoDay.format(d.createdAt),
          due: d.dueDate,
          customer: d.customerCompany || d.customerName,
          search: [d.customerName, d.customerCompany, d.customerPhone, d.customerEmail].join(" "),
          totalCents: d.totalCents,
          paidCents: d.amountPaidCents,
          converted: !!d.invoice,
        }))}
      />
    </Portal>
  );
}

export async function NewDocument({ kind }: { kind: Kind }) {
  const viewer = await requireCompanyType("DEALER", kind === "QUOTE" ? "quotes" : "invoices");
  const [customers, choices, settings] = await Promise.all([
    listCustomers(viewer),
    listSellable(viewer),
    getInvoiceSettings(viewer),
  ]);
  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <Link href={listPath(kind)} className="text-sm text-indigo-600 underline">
        ← Back
      </Link>
        <h2 className="font-semibold">New {kind === "QUOTE" ? "quote" : "invoice"}</h2>
        <DocumentBuilder
          id={randomUUID()}
          kind={kind}
          customers={customers.map((c) => ({
            id: c.id, name: c.name, company: c.company, email: c.email, phone: c.phone, address: c.address,
          }))}
          choices={choices}
          today={businessDay()}
          defaultTax={settings.defaultTaxBps ? String(settings.defaultTaxBps / 100) : ""}
        />
    </Portal>
  );
}

export async function EditDocument({ kind, id, adding }: { kind: Kind; id: string; adding: boolean }) {
  const viewer = await requireCompanyType("DEALER", kind === "QUOTE" ? "quotes" : "invoices");
  const d = await getDocument(viewer, id);
  if (!d || d.kind !== kind) notFound();
  const [customers, choices] = await Promise.all([listCustomers(viewer), listSellable(viewer)]);
  const dollars = (cents: number) => (cents ? (cents / 100).toFixed(2) : "");
  const percent = (bps: number) => (bps ? String(bps / 100) : "");

  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <Link href={documentPath(kind, d.id)} className="text-sm text-indigo-600 underline">
        ← Back
      </Link>
      <h2 className="font-semibold">Edit {documentName(d)}</h2>
      <DocumentBuilder
        id={d.id}
        kind={kind}
        customers={customers.map((c) => ({
          id: c.id, name: c.name, company: c.company, email: c.email, phone: c.phone, address: c.address,
        }))}
        choices={choices}
        today={businessDay()}
        defaultTax=""
        editing={{
          customerId: d.customerId,
          shipAddress: d.shipAddress,
          date: d.invoiceDate || isoDay.format(d.createdAt),
          terms: d.termsDays,
          shipping: dollars(d.shippingCents),
          ccFee: percent(d.ccFeeBps),
          tax: percent(d.taxBps),
          note: d.note,
          adding,
          lines: d.lines.map((l) => {
            const mine = choices.find((c) => c.ref.startsWith("own:") && c.modelNumber.toLowerCase() === l.modelNumber.toLowerCase());
            return {
              choice: {
                ref: `line:${l.id}`,
                modelNumber: l.modelNumber,
                sku: "",
                description: l.description,
                priceCents: l.unitPriceCents,
                source: "On this document",
                // What this document already took counts as available to it.
                onHand: mine ? (mine.onHand ?? 0) + (l.fromInventory ? l.quantity : 0) : null,
                vendorStock: null,
              },
              qty: l.quantity,
              price: (l.unitPriceCents / 100).toFixed(2),
              discount: dollars(l.discountCents),
            };
          }),
        }}
      />
    </Portal>
  );
}

export async function DocumentReceipt({ kind, id }: { kind: Kind; id: string }) {
  const viewer = await requireCompanyType("DEALER", kind === "QUOTE" ? "quotes" : "invoices");
  const d = await getDocument(viewer, id);
  if (!d || d.kind !== kind) notFound();
  const s = await getInvoiceSettings(viewer);
  const totals: [string, number][] = [["Subtotal", d.subtotalCents]];
  if (d.discountCents) totals.push(["Discount", -d.discountCents]);
  totals.push(["Tax", d.taxCents]);
  if (d.shippingCents) totals.push(["Shipping", d.shippingCents]);
  if (d.ccFeeCents) totals.push(["Card fee", d.ccFeeCents]);
  totals.push(["TOTAL", d.totalCents]);

  return (
    <Receipt
      seller={[s.name, s.address, [s.city, s.state, s.zip].filter(Boolean).join(" "), s.phone]}
      title={documentName(d)}
      date={day.format(d.createdAt)}
      customer={d.customerCompany || d.customerName}
      lines={d.lines.map((l) => ({ ...l, netCents: lineNet(l) }))}
      totals={totals}
      payments={d.payments}
      balance={kind === "INVOICE" ? d.totalCents - d.amountPaidCents : undefined}
      back={documentPath(kind, d.id)}
      pdf={`/api/documents/${d.id}/pdf`}
    />
  );
}

export async function ViewDocument({ kind, id, emailing }: { kind: Kind; id: string; emailing?: boolean }) {
  const viewer = await requireCompanyType("DEALER", kind === "QUOTE" ? "quotes" : "invoices");
  const d = await getDocument(viewer, id);
  if (!d || d.kind !== kind) notFound();
  const paid = d.amountPaidCents >= d.totalCents;
  const path = documentPath(kind, d.id);
  const [emails, seller, linked] = await Promise.all([
    listEmails(viewer, d.id),
    getInvoiceSettings(viewer),
    kind === "INVOICE" && can(viewer, "purchase_orders") ? getInvoiceOrders(viewer, d.id, d.lines.map((l) => l.modelNumber)) : null,
  ]);
  // Each line goes under the first approved vendor that sells that model.
  const vendors = new Map<string, { name: string; models: string[] }>();
  let unassigned = 0;
  for (const l of linked ? d.lines : []) {
    const match = linked!.products.find((p) => p.modelKey === l.modelNumber.toLowerCase());
    if (!match) {
      unassigned += l.quantity;
      continue;
    }
    const v = vendors.get(match.vendor.id) ?? { name: match.vendor.name, models: [] };
    v.models.push(`${l.quantity} × ${l.modelNumber}`);
    vendors.set(match.vendor.id, v);
  }
  const totals = [{ label: "Subtotal", value: formatMoney(d.subtotalCents) }];
  if (d.discountCents > 0) totals.push({ label: "Discount", value: `− ${formatMoney(d.discountCents)}` });
  totals.push({ label: `Tax${d.taxBps ? ` (${d.taxBps / 100}%)` : ""}`, value: formatMoney(d.taxCents) });
  if (d.shippingCents > 0) totals.push({ label: "Shipping", value: formatMoney(d.shippingCents) });
  if (d.ccFeeCents > 0) totals.push({ label: `Card fee (${d.ccFeeBps / 100}%)`, value: formatMoney(d.ccFeeCents) });

  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <InvoiceView
        title={documentName(d)}
        back={listPath(kind)}
        customer={
          <div className="text-sm">
            <p className="text-zinc-500">
              {day.format(d.createdAt)}
              {d.convertedFrom && (
                <>
                  {" · From "}
                  <Link href={documentPath("QUOTE", d.convertedFrom.id)} className="text-indigo-600 underline">
                    Quote {d.convertedFrom.number}
                  </Link>
                </>
              )}
            </p>
            <p className="mt-1">
              <span className="text-zinc-400">{kind === "QUOTE" ? "Quote for " : "Bill to "}</span>
              <span className="font-medium">{d.customerCompany || d.customerName}</span>
              {d.customerCompany && <span className="text-zinc-400"> · Attn: {d.customerName}</span>}
              {[d.customerEmail, d.customerPhone].filter(Boolean).map((v) => (
                <span key={v} className="text-zinc-400">
                  {" "}
                  · {v}
                </span>
              ))}
              {d.customerAddress && <span className="block text-xs text-zinc-400">{d.customerAddress}</span>}
              {d.shipAddress && <span className="block text-xs text-zinc-400">Ship to: {d.shipAddress}</span>}
            </p>
            {kind === "INVOICE" && d.dueDate && (
              <p className="mt-1">
                <span className="text-zinc-400">Terms {termsLabel(d.termsDays)} · </span>
                <span className="font-medium">
                  Due {new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(d.dueDate))}
                </span>
              </p>
            )}
          </div>
        }
        note={d.note}
        lines={d.lines.map((l) => ({
          ...l,
          hint: kind === "INVOICE" && !l.fromInventory ? "Not from your inventory" : undefined,
        }))}
        totals={totals}
        totalCents={d.totalCents}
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
              id={d.id}
              ask={
                kind === "QUOTE"
                  ? `Delete ${documentName(d)}? This can't be undone.`
                  : `Delete ${documentName(d)}? This can't be undone. Items taken from your inventory go back, and its payments are removed.`
              }
            />}
            {/* A plain link: the browser downloads the file. */}
            <a href={`/api/documents/${d.id}/pdf`} download className="btn-secondary">
              Download PDF
            </a>
            {kind === "QUOTE" &&
              (d.invoice ? (
                <Link href={documentPath("INVOICE", d.invoice.id)} className="btn-ghost text-indigo-600">
                  Converted to Invoice {d.invoice.number}
                </Link>
              ) : (
                can(viewer, "invoices") && <ConvertButton quoteId={d.id} />
              ))}
          </>
        }
      >
        {kind === "INVOICE" && (
          <InvoiceCard title="Payments">
            <div className="space-y-2 text-sm">
              {d.payments.map((p) => (
                <p key={p.id} className="text-zinc-500">
                  Paid {formatMoney(p.amountCents)} by {p.method} on {p.paidOn}
                  {p.reference && ` (${p.reference})`}
                </p>
              ))}
              {paid ? (
                <p className="font-semibold text-green-700">
                  PAID IN FULL
                  {d.amountPaidCents > d.totalCents && ` · you owe the customer ${formatMoney(d.amountPaidCents - d.totalCents)}`}
                </p>
              ) : (
                <>
                  <p className="font-semibold text-amber-700">Balance due {formatMoney(d.totalCents - d.amountPaidCents)}</p>
                  {can(viewer, "payments") && (
                    <PaymentForm documentId={d.id} paidCents={d.amountPaidCents} balanceCents={d.totalCents - d.amountPaidCents} />
                  )}
                </>
              )}
            </div>
          </InvoiceCard>
        )}
        {linked && (
          <InvoiceCard title="Purchase orders">
            <div className="space-y-3 text-sm">
              {linked.orders.map((o) => (
                <p key={o.id}>
                  <Link href={`/dealer/orders/${o.id}`} className="text-indigo-600 underline">
                    PO {o.number}
                  </Link>{" "}
                  to {o.vendor.name} · {STATUS_LABEL[o.status]}
                </p>
              ))}
              {[...vendors].map(([vendorId, v]) => (
                <div key={vendorId} className="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-2">
                  <p className="min-w-0 flex-1 basis-56 break-words">
                    <span className="font-medium">{v.name}</span> <span className="text-zinc-500">{v.models.join(", ")}</span>
                  </p>
                  <Link href={`/dealer/orders/new?vendor=${vendorId}&invoice=${d.id}`} className="btn-secondary">
                    {linked.orders.some((o) => o.vendorId === vendorId) ? "Order again" : "Create PO"}
                  </Link>
                </div>
              ))}
              {vendors.size === 0 && <p className="text-zinc-400">None of these items are sold by your vendors.</p>}
              {unassigned > 0 && vendors.size > 0 && <p className="text-zinc-400">{unassigned} item(s) have no vendor and are not included in any PO.</p>}
            </div>
          </InvoiceCard>
        )}
        {emails.length > 0 && (
          <InvoiceCard title="Emails">
            <ul className="space-y-0.5 text-xs text-zinc-600">
              {emails.map((e) => (
                <li key={e.id}>
                  <span className={e.sent ? "" : "font-medium text-red-600"}>{e.sent ? "Sent" : "Failed to send"}</span> to {e.toEmail} ·{" "}
                  {day.format(e.createdAt)} · by {e.sentBy}
                </li>
              ))}
            </ul>
          </InvoiceCard>
        )}
      </InvoiceView>
      {emailing && (
        <EmailModal
          id={d.id}
          back={path}
          ready={emailReady()}
          to={d.customerEmail}
          subject={`${documentName(d)} from ${seller.name}`}
          message={`Hello ${d.customerName},\n\nYour ${documentName(d).toLowerCase()} for ${formatMoney(d.totalCents)} is attached.\n\nThank you,\n${seller.name}`}
          pdf={`/api/documents/${d.id}/pdf`}
        />
      )}
    </Portal>
  );
}
