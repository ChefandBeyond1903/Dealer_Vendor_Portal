import { ViewDocument } from "@/components/DocumentPages";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ViewDocument kind="INVOICE" id={(await params).id} />;
}
