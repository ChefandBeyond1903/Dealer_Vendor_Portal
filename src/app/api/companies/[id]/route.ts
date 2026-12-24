import { getViewer, listColleagues } from "@/lib/dal";

/**
 * A company by id — only ever the caller's own. Someone else's id and a
 * made-up id get the same 404, so ids can't be probed.
 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Not signed in" }, { status: 401 });
  if ((await params).id !== viewer.company.id) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  return Response.json({ company: viewer.company, people: await listColleagues(viewer) });
}
