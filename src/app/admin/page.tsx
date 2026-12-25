import { AccessButton } from "@/components/AccountForms";
import { Portal } from "@/components/Portal";
import { listAccounts, requireCompanyType } from "@/lib/dal";

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Chicago" });

const GROUPS = [
  ["PENDING", "Waiting for approval"],
  ["APPROVED", "Approved"],
  ["BLOCKED", "Not approved"],
] as const;

export default async function AdminPage() {
  const viewer = await requireCompanyType("ADMIN", null);
  const accounts = await listAccounts(viewer);
  return (
    <Portal viewer={viewer} title="Admin" hidePeople>
      {GROUPS.map(([status, heading]) => {
        const list = accounts.filter((a) => a.status === status);
        return (
          <section key={status} className="rounded-lg border border-zinc-200 bg-white p-4">
            <h2 className="mb-2 font-semibold">
              {heading} ({list.length})
            </h2>
            <ul className="divide-y divide-zinc-100 text-sm">
              {list.map((a) => {
                const place = [a.address, a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
                const details = [a.contactName, a.phone, a.email, place, a.website, a.taxId && `Tax ID ${a.taxId}`].filter(Boolean);
                return (
                  <li key={a.id} className="flex flex-wrap items-start gap-2 py-2">
                    <div className="min-w-0 flex-1 basis-60 break-words">
                      <p>
                        <span className="font-medium">{a.name}</span>{" "}
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs">{a.type === "VENDOR" ? "Vendor" : "Dealer"}</span>
                      </p>
                      <p className="text-zinc-500">
                        {a.users.map((u) => `${u.name} (${u.email})`).join(", ")} · signed up {day.format(a.createdAt)}
                      </p>
                      <p className="text-zinc-500">{details.length ? details.join(" · ") : "No company information entered yet."}</p>
                    </div>
                    {status !== "APPROVED" && <AccessButton companyId={a.id} status="APPROVED" label="Approve" />}
                    {status !== "BLOCKED" && (
                      <AccessButton
                        companyId={a.id}
                        status="BLOCKED"
                        label={status === "PENDING" ? "Reject" : "Remove access"}
                        warn={status === "APPROVED" ? `Remove ${a.name}'s access to the portal?` : undefined}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </Portal>
  );
}
