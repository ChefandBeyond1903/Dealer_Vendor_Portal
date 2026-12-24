import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Portal } from "@/components/Portal";
import { ConvertButton, DocumentBuilder } from "@/components/SalesForms";
import { getDocument, listCustomers, listDocuments, listSellable, requireCompanyType } from "@/lib/dal";
import { documentName, documentPath } from "@/lib/documents";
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
  const [customers, choices] = await Promise.all([listCustomers(viewer), listSellable(viewer)]);
  return (
    <Portal viewer={viewer} title="Dealer portal" hidePeople>
      <Link href={listPath(kind)} className="text-sm text-indigo-600 underline">
        ← Back
      </Link>
      <section className={card}>
        <h2 className="mb-3 font-semibold">New {kind === "QUOTE" ? "quote" : "invoice"}</h2>
        <DocumentBuilder
          id={randomUUID()}
          kind={kind}
          customers={customers.map((c) => ({ id: c.id, name: c.name }))}
          choices={choices}
        />
      </section>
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
          {d.customerName}
          <span className="text-zinc-500">
            {[d.customerAddress, d.customerPhone, d.customerEmail].filter(Boolean).map((v) => ` · ${v}`)}
          </span>
        </p>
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
                {kind === "INVOICE" && !l.fromInventory && <p className="text-zinc-500">Not from your inventory</p>}
              </div>
              <span>
                {l.quantity} × {formatMoney(l.unitPriceCents)} = {formatMoney(l.quantity * l.unitPriceCents)}
              </span>
            </li>
          ))}
        </ul>
        {d.note && <p className="whitespace-pre-line break-words">{d.note}</p>}
        <div className="border-t border-zinc-200 pt-2">
          <p>Subtotal {formatMoney(d.subtotalCents)}</p>
          {d.taxBps > 0 && (
            <p>
              Tax ({d.taxBps / 100}%) {formatMoney(d.taxCents)}
            </p>
          )}
          <p className="font-semibold">Total {formatMoney(d.totalCents)}</p>
        </div>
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
