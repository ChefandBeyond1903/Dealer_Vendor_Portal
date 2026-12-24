import { getOwnLogo, getViewer } from "@/lib/dal";

/** The signed-in company's own logo. */
export async function GET() {
  const viewer = await getViewer();
  const logo = viewer && (await getOwnLogo(viewer));
  if (!logo) return Response.json({ error: "Not found" }, { status: 404 });
  return new Response(new Uint8Array(logo.data), {
    headers: { "Content-Type": logo.mime, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" },
  });
}
