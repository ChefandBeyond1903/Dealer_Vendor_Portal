import { Nav } from "@/components/Nav";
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
      <Nav
        kind={viewer.company.type}
        approved={viewer.company.status === "APPROVED"}
        company={viewer.company.name}
        person={viewer.name}
        role={viewer.role}
        permissions={viewer.permissions}
      />
      <main className="w-full flex-1 space-y-4 p-4">
        <p className="sr-only">{title}</p>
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
