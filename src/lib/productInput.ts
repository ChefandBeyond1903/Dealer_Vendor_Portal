import { z } from "zod";

/* One set of rules for product values, used by the form and the CSV import. */

export const MAX_SPEC_SHEET_BYTES = 10 * 1024 * 1024;

const blankToNull = (v: string) => (v === "" ? null : v);

/** "1,299.5" or "$1,299.50" to cents. */
export function money(label: string) {
  return z
    .string()
    .trim()
    .transform((v) => v.replace(/^\$/, "").replaceAll(",", ""))
    .pipe(z.string().regex(/^\d{1,7}(\.\d{1,2})?$/, `${label}: enter a price like 199.99.`))
    .transform((v) => Math.round(Number(v) * 100));
}

export function optionalMoney(label: string) {
  return z.string().trim().transform(blankToNull).pipe(money(label).nullable());
}

function optionalSize(label: string) {
  return z
    .string()
    .trim()
    .transform(blankToNull)
    .pipe(
      z
        .string()
        .regex(/^\d{1,6}(\.\d{1,3})?$/, `${label}: enter a number like 24.5.`)
        .transform(Number)
        .nullable(),
    );
}

export const productFields = {
  modelNumber: z.string().trim().min(1, "Enter a model number.").max(60, "Model number is too long."),
  sku: z.string().trim().max(60, "SKU is too long.").default(""),
  category: z.string().trim().max(60, "Category is too long.").default(""),
  description: z.string().trim().min(1, "Enter a description.").max(2000, "Description is too long."),
  listPriceCents: money("List price"),
  mapPriceCents: optionalMoney("MAP price"),
  umrpCents: optionalMoney("UMRP"),
  weightLb: optionalSize("Weight"),
  widthIn: optionalSize("Width"),
  depthIn: optionalSize("Depth"),
  heightIn: optionalSize("Height"),
};

export const productSchema = z.object(productFields);
export type ProductValues = z.infer<typeof productSchema>;
