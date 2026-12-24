import { getViewer, listColleagues } from "@/lib/dal";

/** The caller's own company. There is deliberately no id to pass in. */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Not signed in" }, { status: 401 });
  return Response.json({ company: viewer.company, people: await listColleagues(viewer) });
}
