import { getApprovedCatalog, getViewer } from "@/lib/dal";

/** A vendor's products, for dealers it has approved. Anyone else gets a 404. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Not signed in" }, { status: 401 });
  const vendor = await getApprovedCatalog(viewer, (await params).id);
  if (!vendor) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(vendor);
}
