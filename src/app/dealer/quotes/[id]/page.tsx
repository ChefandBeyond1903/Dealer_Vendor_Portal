import { ViewDocument } from "@/components/DocumentPages";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ViewDocument kind="QUOTE" id={(await params).id} />;
}
