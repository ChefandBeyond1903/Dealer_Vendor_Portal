import { parseCsv } from "@/lib/csv";
import { productFields, type ProductValues } from "@/lib/productInput";

export const MAX_ROWS = 5000;

type Field = keyof ProductValues | "active";

// Header names are matched ignoring capitals, spaces and punctuation.
const HEADERS: Record<string, Field> = {
  modelnumber: "modelNumber", model: "modelNumber", modelno: "modelNumber",
  description: "description",
  sku: "sku", skunumber: "sku", skuno: "sku",
  category: "category",
  listprice: "listPriceCents", list: "listPriceCents",
  mapprice: "mapPriceCents", map: "mapPriceCents",
  umrp: "umrpCents", umrpprice: "umrpCents",
  weightlb: "weightLb", weight: "weightLb", weightlbs: "weightLb",
  widthin: "widthIn", width: "widthIn",
  depthin: "depthIn", depth: "depthIn",
  heightin: "heightIn", height: "heightIn",
  active: "active",
};

/** Only the columns that had a value, so a blank cell never wipes existing data. */
export type ImportRow = { line: number; values: Partial<ProductValues> & { modelNumber: string; active?: boolean } };

export function readProductCsv(text: string): { rows: ImportRow[]; errors: string[] } {
  const fail = (error: string) => ({ rows: [], errors: [error] });
  let table: string[][];
  try {
    table = parseCsv(text);
  } catch (err) {
    return fail((err as Error).message);
  }
  const columns = (table[0] ?? []).map((h) => HEADERS[h.toLowerCase().replace(/[^a-z]/g, "")]);
  if (!columns.includes("modelNumber")) return fail("The first row needs a model_number column.");
  const known = columns.filter(Boolean);
  if (new Set(known).size !== known.length) return fail("The same column appears twice.");
  if (table.length - 1 > MAX_ROWS) return fail(`Import at most ${MAX_ROWS} rows at a time.`);

  const rows: ImportRow[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    if (cells.every((c) => c.trim() === "")) return;
    const values: Record<string, unknown> = {};
    for (const [n, field] of columns.entries()) {
      const cell = (cells[n] ?? "").trim();
      if (!field || cell === "") continue;
      if (field === "active") {
        const yes = /^(yes|y|true|1|active)$/i.test(cell);
        if (!yes && !/^(no|n|false|0|inactive)$/i.test(cell)) errors.push(`Row ${line}: active must be yes or no.`);
        values.active = yes;
        continue;
      }
      const parsed = productFields[field].safeParse(cell);
      if (parsed.success) values[field] = parsed.data;
      else errors.push(`Row ${line}: ${parsed.error.issues[0].message}`);
    }
    const model = (cells[columns.indexOf("modelNumber")] ?? "").trim();
    if (!model) errors.push(`Row ${line}: model number is missing.`);
    else if (seen.has(model.toLowerCase())) errors.push(`Row ${line}: ${model} is in the file twice.`);
    seen.add(model.toLowerCase());
    rows.push({ line, values: values as ImportRow["values"] });
  });
  if (!rows.length && !errors.length) errors.push("The file has no products in it.");
  return { rows, errors };
}
