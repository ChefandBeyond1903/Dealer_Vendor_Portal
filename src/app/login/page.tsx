import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { getViewer, homeFor } from "@/lib/dal";

export default async function LoginPage() {
  const viewer = await getViewer();
  if (viewer) redirect(homeFor(viewer.company.type));
  return <AuthForm mode="login" />;
}
