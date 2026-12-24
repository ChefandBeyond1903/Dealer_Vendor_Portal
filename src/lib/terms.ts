/* Payment terms and due dates. */

export const TERMS_DAYS = [0, 15, 30, 45, 60, 90];
export const DEFAULT_TERMS_DAYS = 30;

export const termsLabel = (days: number) => (days === 0 ? "Due on receipt" : `Net ${days}`);

/** The calendar day in the business's time zone, `plusDays` from now, as YYYY-MM-DD. */
export function businessDay(plusDays = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  return new Date(Date.parse(today) + plusDays * 86_400_000).toISOString().slice(0, 10);
}
