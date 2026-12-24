import Link from "next/link";
import { logout } from "@/app/actions";
import { listColleagues, type Viewer } from "@/lib/dal";

/** The signed-in frame shared by the vendor and dealer areas. */
export async function Portal({
  viewer,
  title,
  children,
  hidePeople,
}: {
  viewer: Viewer;
  title: string;
  children?: React.ReactNode;
  hidePeople?: boolean;
}) {
  const people = await listColleagues(viewer);
  return (
    <>
      <header className="flex flex-wrap items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-zinc-500">
          {viewer.company.name} · {viewer.name}
        </span>
        {viewer.company.type !== "ADMIN" && (
          <Link href="/settings" className="ml-auto text-sm text-indigo-600 underline">
            Settings
          </Link>
        )}
        <form action={logout} className={viewer.company.type === "ADMIN" ? "ml-auto" : ""}>
          <button className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm">Sign out</button>
        </form>
      </header>
      {viewer.company.type === "DEALER" && viewer.company.status === "APPROVED" && (
        <nav className="flex flex-wrap gap-x-4 gap-y-1 border-b border-zinc-200 bg-white px-4 py-2 text-sm text-indigo-600">
          <Link href="/dealer">Vendors</Link>
          <Link href="/dealer/catalog">Catalog</Link>
          <Link href="/dealer/orders">Orders</Link>
          <Link href="/dealer/bills">Bills</Link>
          <Link href="/dealer/inventory">My inventory</Link>
          <Link href="/dealer/customers">Customers</Link>
          <Link href="/dealer/quotes">Quotes</Link>
          <Link href="/dealer/invoices">Invoices</Link>
        </nav>
      )}
      <main className="w-full flex-1 space-y-4 p-4">
        {children}
        {!hidePeople && (
          <section className="rounded-lg border border-zinc-200 bg-white p-4">
            <h2 className="mb-2 font-semibold">People at {viewer.company.name}</h2>
            <ul className="divide-y divide-zinc-100 text-sm">
              {people.map((p) => (
                <li key={p.id} className="py-1.5">
                  {p.name} <span className="text-zinc-500">· {p.email}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
