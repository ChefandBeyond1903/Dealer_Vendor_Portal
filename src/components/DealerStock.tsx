type Row = { available: number; onOrder: number; eta: string | null; warehouse: { name: string } };

const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

/** What a dealer sees: exact quantities in each warehouse that has any. */
export function DealerStock({ stock }: { stock: Row[] }) {
  if (!stock.length) return <p className="text-red-700">Out of stock</p>;
  return (
    <ul>
      {stock.map((s) => (
        <li key={s.warehouse.name}>
          <span className="font-medium">{s.warehouse.name}:</span> {s.available} available
          {s.onOrder > 0 && (
            <span className="text-zinc-500">
              {" "}
              · {s.onOrder} on order{s.eta && `, expected ${day.format(new Date(s.eta))}`}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
