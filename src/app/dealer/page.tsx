import { Portal } from "@/components/Portal";
import { requireCompanyType } from "@/lib/dal";

export default async function DealerPage() {
  const viewer = await requireCompanyType("DEALER");
  return <Portal viewer={viewer} title="Dealer portal" />;
}
