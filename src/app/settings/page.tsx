import Link from "next/link";
import { redirect } from "next/navigation";
import { InvoiceSettingsForm, LogoForm, ProfileForm } from "@/components/AccountForms";
import { Portal } from "@/components/Portal";
import { can } from "@/lib/permissions";
import { getAccount, getCompanyProfile, getInvoiceSettings, landingFor } from "@/lib/dal";

export default async function SettingsPage() {
  const account = await getAccount();
  if (!account) redirect("/login");
  if (account.company.type === "ADMIN") redirect("/admin");
  if (!can(account, "settings")) {
    return (
      <Portal viewer={account} title="Settings" hidePeople>
        <h1 className="text-xl font-semibold">{account.name}</h1>
        <p className="text-sm text-zinc-500">{account.email}. Company settings are managed by your admin.</p>
      </Portal>
    );
  }
  const profile = await getCompanyProfile(account);
  const invoice =
    account.company.type === "DEALER" && account.company.status === "APPROVED" ? await getInvoiceSettings(account) : null;
  return (
    <Portal viewer={account} title="Settings" hidePeople>
      <Link href={landingFor(account)} className="text-sm text-indigo-600 underline">
        ← Back
      </Link>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">Company information</h2>
        <ProfileForm initial={profile} />
      </section>
      {invoice && (
        <>
          <section className="rounded-lg border border-zinc-200 bg-white p-4">
            <h2 className="mb-3 font-semibold">Logo for quotes and invoices</h2>
            <LogoForm hasLogo={!!invoice.logo} />
          </section>
          <section className="rounded-lg border border-zinc-200 bg-white p-4">
            <h2 className="mb-3 font-semibold">Quote and invoice text</h2>
            <InvoiceSettingsForm
              initial={{
                defaultTax: invoice.defaultTaxBps ? String(invoice.defaultTaxBps / 100) : "",
                invoiceFinePrint: invoice.invoiceFinePrint,
                quoteFinePrint: invoice.quoteFinePrint,
                quoteTerms: invoice.quoteTerms,
              }}
            />
          </section>
        </>
      )}
    </Portal>
  );
}
