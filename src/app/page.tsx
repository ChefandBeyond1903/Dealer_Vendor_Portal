import { redirect } from "next/navigation";
import { getViewer, homeFor } from "@/lib/dal";

export default async function Home() {
  const viewer = await getViewer();
  redirect(viewer ? homeFor(viewer.company.type) : "/login");
}
