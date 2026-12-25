import { DocumentReceipt } from "@/components/DocumentPages";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <DocumentReceipt kind="INVOICE" id={(await params).id} />;
}
