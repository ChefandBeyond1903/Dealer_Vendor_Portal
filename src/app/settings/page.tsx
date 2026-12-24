import Link from "next/link";
import { redirect } from "next/navigation";
import { ProfileForm } from "@/components/AccountForms";
import { Portal } from "@/components/Portal";
import { getAccount, getCompanyProfile, landingFor } from "@/lib/dal";

export default async function SettingsPage() {
  const account = await getAccount();
  if (!account) redirect("/login");
  if (account.company.type === "ADMIN") redirect("/admin");
  const profile = await getCompanyProfile(account);
  return (
    <Portal viewer={account} title="Settings" hidePeople>
      <Link href={landingFor(account)} className="text-sm text-indigo-600 underline">
        ← Back
      </Link>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">Company information</h2>
        <ProfileForm initial={profile} />
      </section>
    </Portal>
  );
}
