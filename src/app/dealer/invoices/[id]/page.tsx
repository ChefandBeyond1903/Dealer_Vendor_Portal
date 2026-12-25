import { ViewDocument } from "@/components/DocumentPages";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ email?: string }>;
}) {
  return <ViewDocument kind="INVOICE" id={(await params).id} emailing={!!(await searchParams).email} />;
}
