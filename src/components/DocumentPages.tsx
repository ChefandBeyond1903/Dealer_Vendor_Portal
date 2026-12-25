import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Portal } from "@/components/Portal";
import { DocumentBuilder } from "@/components/DocumentBuilder";
import { DocumentTable } from "@/components/DocumentTable";
import { InvoiceCard, InvoiceView } from "@/components/InvoiceView";
import { ConvertButton, PaymentForm } from "@/components/SalesForms";
import { getDocument, getInvoiceSettings, listCustomers, listDocuments, listSellable, requireCompanyType } from "@/lib/dal";
import { documentName, documentPath } from "@/lib/documents";
import { businessDay, termsLabel } from "@/lib/terms";
import { formatMoney } from "@/lib/money";

/* The list, new and view pages, shared by quotes and invoices. */

type Kind = "QUOTE" | "INVOICE";

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Chicago" });
const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" });
const listPath = (kind: Kind) => (kind === "QUOTE" ? "/dealer/quotes" : "/dealer/invoices");

export async function DocumentList({ kind }: { kind: Kind }) {
  const viewer = await requireCompanyType("DEALER");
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
  const viewer = await requireCompanyType("DEALER");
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

export async function ViewDocument({ kind, id }: { kind: Kind; id: string }) {
  const viewer = await requireCompanyType("DEALER");
  const d = await getDocument(viewer, id);
  if (!d || d.kind !== kind) notFound();
  const paid = d.amountPaidCents >= d.totalCents;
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
                <ConvertButton quoteId={d.id} />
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
                <p className="font-semibold text-green-700">PAID IN FULL</p>
              ) : (
                <>
                  <p className="font-semibold text-amber-700">Balance due {formatMoney(d.totalCents - d.amountPaidCents)}</p>
                  <PaymentForm documentId={d.id} paidCents={d.amountPaidCents} balanceCents={d.totalCents - d.amountPaidCents} />
                </>
              )}
            </div>
          </InvoiceCard>
        )}
      </InvoiceView>
    </Portal>
  );
}
