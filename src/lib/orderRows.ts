import { STATUS_LABEL } from "@/components/OrderDetails";
import type { OrderRow } from "@/components/OrderTable";

const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" });

type Order = {
  status: OrderRow["status"];
  subtotalCents: number;
  freightCents: number | null;
  createdAt: Date;
  receivedAt: Date | null;
  lines: { modelNumber: string; quantity: number }[];
};

/** The parts of a list row that are the same for both sides. */
export function orderRow(o: Order) {
  const items = o.lines.reduce((sum, l) => sum + l.quantity, 0);
  return {
    search: o.lines.map((l) => l.modelNumber).join(" "),
    items,
    received: o.receivedAt ? items : 0,
    costCents: o.subtotalCents + (o.freightCents ?? 0),
    status: o.status,
    label: STATUS_LABEL[o.status],
    created: isoDay.format(o.createdAt),
  };
}
