import { redirect } from "next/navigation";
import { getAccount, landingFor } from "@/lib/dal";

export default async function Home() {
  const viewer = await getAccount();
  redirect(viewer ? landingFor(viewer) : "/login");
}
