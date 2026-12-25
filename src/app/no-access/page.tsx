import Link from "next/link";
import { redirect } from "next/navigation";
import { Portal } from "@/components/Portal";
import { getViewer } from "@/lib/dal";
import { firstPage } from "@/lib/permissions";

export default async function NoAccessPage() {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const start = firstPage(viewer.company.type, viewer);
  return (
    <Portal viewer={viewer} title="No access" hidePeople>
      <h1 className="text-xl font-semibold">You don&apos;t have access to that</h1>
      <p className="text-sm text-zinc-500">Ask your company&apos;s admin if you need it.</p>
      {start !== "/no-access" && (
        <Link href={start} className="btn-primary inline-block">
          Go to my pages
        </Link>
      )}
    </Portal>
  );
}
