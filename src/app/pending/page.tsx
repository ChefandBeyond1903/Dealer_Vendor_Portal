import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/app/actions";
import { getAccount, homeFor } from "@/lib/dal";

export default async function PendingPage() {
  const account = await getAccount();
  if (!account) redirect("/login");
  if (account.company.status === "APPROVED") redirect(homeFor(account.company.type));
  const waiting = account.company.status === "PENDING";
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-3 p-4 text-sm">
      <h1 className="text-xl font-semibold">{waiting ? "Waiting for approval" : "Account not approved"}</h1>
      <p>
        {waiting
          ? `An administrator has to approve ${account.company.name} before you can use the portal. Adding your company information helps them decide.`
          : `${account.company.name} doesn't have access to the portal. Contact the administrator if you think this is a mistake.`}
      </p>
      <Link href="/settings" className="text-indigo-600 underline">
        Company information
      </Link>
      <form action={logout}>
        <button className="rounded-md border border-zinc-300 px-3 py-1.5">Sign out</button>
      </form>
    </main>
  );
}
