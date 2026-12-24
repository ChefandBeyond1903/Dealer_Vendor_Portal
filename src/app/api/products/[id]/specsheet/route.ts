import { getSpecSheet, getViewer } from "@/lib/dal";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Not signed in" }, { status: 401 });
  const sheet = await getSpecSheet(viewer, (await params).id);
  if (!sheet) return Response.json({ error: "Not found" }, { status: 404 });
  return new Response(new Uint8Array(sheet.data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(sheet.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
