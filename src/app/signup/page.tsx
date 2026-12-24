import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { getAccount, landingFor } from "@/lib/dal";

export default async function SignupPage() {
  const viewer = await getAccount();
  if (viewer) redirect(landingFor(viewer));
  return <AuthForm mode="signup" />;
}
