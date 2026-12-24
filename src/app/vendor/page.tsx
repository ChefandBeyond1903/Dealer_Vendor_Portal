import { Portal } from "@/components/Portal";
import { requireCompanyType } from "@/lib/dal";

export default async function VendorPage() {
  const viewer = await requireCompanyType("VENDOR");
  return <Portal viewer={viewer} title="Vendor portal" />;
}
