import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Portal } from "@/components/Portal";
import { DocumentBuilder } from "@/components/DocumentBuilder";
import { ConvertButton, PaymentForm } from "@/components/SalesForms";
import { getDocument, getInvoiceSettings, listCustomers, listDocuments, listSellable, requireCompanyType } from "@/lib/dal";
import { documentName, documentPath, lineNet } from "@/lib/documents";
import { businessDay, termsLabel } from "@/lib/terms";
import { formatMoney } from "@/lib/money";

/* The list, new and view pages, shared by quotes and invoices. */

type Kind = "QUOTE" | "INVOICE";

const card = "rounded-lg border border-zinc-200 bg-white p-4";
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Chicago" });
const listPath = (kind: Kind) => (kind === "QUOTE" ? "/dealer/quotes" : "/dealer/invoices");

export async function DocumentList({ kind }: { kind: Kind }) {
  const viewer = await requireCompanyType("DEALER");
  const docs = await listDocuments(viewer, kind);
  const title = kind === "QUOTE" ? "Quotes" : "Invoices";
  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <section className={card}>
        <div className="mb-2 flex items-center">
          <h2 className="mr-auto font-semibold">{title}</h2>
          <Link href={`${listPath(kind)}/new`} className="rounded-md bg-indigo-600 px-3 py-1 text-sm font-medium text-white">
            New {kind === "QUOTE" ? "quote" : "invoice"}
          </Link>
        </div>
        {docs.length === 0 && <p className="text-sm text-zinc-500">No {title.toLowerCase()} yet.</p>}
        <ul className="divide-y divide-zinc-100 text-sm">
          {docs.map((d) => (
            <li key={d.id} className="py-2">
              <Link href={documentPath(kind, d.id)} className="flex flex-wrap gap-x-3">
                <span className="font-medium text-indigo-600 underline">{documentName(d)}</span>
                <span>{d.customerName}</span>
                <span className="text-zinc-500">{day.format(d.createdAt)}</span>
                {d.invoice && <span className="text-green-700">Invoiced</span>}
                {kind === "INVOICE" &&
                  (d.amountPaidCents >= d.totalCents ? (
                    <span className="text-green-700">Paid</span>
                  ) : (
                    <span className="text-amber-700">Owes {formatMoney(d.totalCents - d.amountPaidCents)}</span>
                  ))}
                <span className="ml-auto">{formatMoney(d.totalCents)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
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
  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <Link href={listPath(kind)} className="text-sm text-indigo-600 underline">
        ← Back
      </Link>
      <section className={`${card} space-y-3 text-sm`}>
        <h2 className="text-base font-semibold">{documentName(d)}</h2>
        <p className="break-words">
          {d.customerCompany ? `${d.customerCompany} · Attn: ${d.customerName}` : d.customerName}
          <span className="text-zinc-500">
            {[d.customerAddress, d.customerPhone, d.customerEmail].filter(Boolean).map((v) => ` · ${v}`)}
          </span>
        </p>
        {d.shipAddress && <p className="break-words">Ship to: {d.shipAddress}</p>}
        {kind === "INVOICE" && d.dueDate && (
          <p>
            {termsLabel(d.termsDays)} · Due {new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(d.dueDate))}
          </p>
        )}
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
        <ul className="divide-y divide-zinc-100">
          {d.lines.map((l) => (
            <li key={l.id} className="flex flex-wrap gap-2 py-2">
              <div className="min-w-0 flex-1 basis-56 break-words">
                <p className="font-medium">{l.modelNumber}</p>
                <p>{l.description}</p>
                {l.discountCents > 0 && <p className="text-zinc-500">Discount − {formatMoney(l.discountCents)}</p>}
                {kind === "INVOICE" && !l.fromInventory && <p className="text-zinc-500">Not from your inventory</p>}
              </div>
              <span>
                {l.quantity} × {formatMoney(l.unitPriceCents)} = {formatMoney(lineNet(l))}
              </span>
            </li>
          ))}
        </ul>
        {d.note && <p className="whitespace-pre-line break-words">{d.note}</p>}
        <div className="border-t border-zinc-200 pt-2">
          <p>Subtotal {formatMoney(d.subtotalCents)}</p>
          {d.discountCents > 0 && <p>Discount − {formatMoney(d.discountCents)}</p>}
          {d.taxBps > 0 && (
            <p>
              Tax ({d.taxBps / 100}%) {formatMoney(d.taxCents)}
            </p>
          )}
          {d.shippingCents > 0 && <p>Shipping {formatMoney(d.shippingCents)}</p>}
          {d.ccFeeCents > 0 && (
            <p>
              Card fee ({d.ccFeeBps / 100}%) {formatMoney(d.ccFeeCents)}
            </p>
          )}
          <p className="font-semibold">Total {formatMoney(d.totalCents)}</p>
          {d.payments.map((p) => (
            <p key={p.id} className="text-zinc-500">
              Paid {formatMoney(p.amountCents)} by {p.method} on {p.paidOn}
              {p.reference && ` (${p.reference})`}
            </p>
          ))}
          {kind === "INVOICE" &&
            (d.amountPaidCents >= d.totalCents ? (
              <p className="font-semibold text-green-700">PAID IN FULL</p>
            ) : (
              <p className="font-semibold text-amber-700">Balance due {formatMoney(d.totalCents - d.amountPaidCents)}</p>
            ))}
        </div>
        {kind === "INVOICE" && d.amountPaidCents < d.totalCents && (
          <PaymentForm documentId={d.id} paidCents={d.amountPaidCents} balanceCents={d.totalCents - d.amountPaidCents} />
        )}
        <div className="flex flex-wrap items-start gap-2">
          {/* A plain link: the browser downloads the file. */}
          <a href={`/api/documents/${d.id}/pdf`} download className="rounded-md border border-zinc-300 px-4 py-2 font-medium">
            Download PDF
          </a>
          {kind === "QUOTE" &&
            (d.invoice ? (
              <Link href={documentPath("INVOICE", d.invoice.id)} className="py-2 text-indigo-600 underline">
                Converted to Invoice {d.invoice.number}
              </Link>
            ) : (
              <ConvertButton quoteId={d.id} />
            ))}
        </div>
      </section>
    </Portal>
  );
}
