import { formatMoney } from "@/lib/money";

export type Basis = "QUANTITY" | "AMOUNT";
export type Rule = { basis: Basis; freeFrom: number | null; rates: { minimum: number; costCents: number }[] };

/** A level in the rule's own terms: "5 units" or "$500.00". */
export const formatLevel = (basis: Basis, value: number) =>
  basis === "AMOUNT" ? formatMoney(value) : `${value} ${value === 1 ? "unit" : "units"}`;

export type Estimate = {
  quantity: number;
  subtotalCents: number;
  /** Null when the vendor has no rate for this order. */
  shippingCents: number | null;
  /** How much more reaches free freight, in basis units. Null if never free. */
  remaining: number | null;
  basis: Basis | null;
};

export function estimateShipping(rule: Rule | null, quantity: number, subtotalCents: number): Estimate {
  if (!rule) return { quantity, subtotalCents, shippingCents: null, remaining: null, basis: null };
  const size = rule.basis === "QUANTITY" ? quantity : subtotalCents;
  const remaining = rule.freeFrom == null ? null : Math.max(0, rule.freeFrom - size);
  // Rates are sorted, so the last one the order reaches applies.
  const rate = rule.rates.filter((r) => r.minimum <= size).at(-1);
  const shippingCents = remaining === 0 ? 0 : (rate?.costCents ?? null);
  return { quantity, subtotalCents, shippingCents, remaining, basis: rule.basis };
}

/** The rule in plain words, for dealers. */
export function describeRule(rule: Rule | null): string[] {
  if (!rule) return ["This vendor hasn't set shipping rates yet."];
  const lines = rule.rates.map((r, i) => {
    const next = rule.rates[i + 1];
    const from = i === 0 ? "Orders" : `From ${formatLevel(rule.basis, r.minimum)}`;
    const upTo = i === 0 && next ? ` under ${formatLevel(rule.basis, next.minimum)}` : "";
    return `${from}${upTo}: ${formatMoney(r.costCents)} shipping`;
  });
  if (rule.freeFrom != null) lines.push(`Free freight from ${formatLevel(rule.basis, rule.freeFrom)}`);
  return lines;
}
