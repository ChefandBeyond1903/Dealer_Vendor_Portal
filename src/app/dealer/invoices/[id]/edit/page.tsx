import { EditDocument } from "@/components/DocumentPages";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ add?: string }>;
}) {
  return <EditDocument kind="INVOICE" id={(await params).id} adding={!!(await searchParams).add} />;
}
