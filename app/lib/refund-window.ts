export const REFUND_WINDOW_DAYS = 14;

/**
 * The last day of a Purchase's Refund window. The window is counted in whole
 * days, not hours: someone who buys at 23:00 still gets the whole of their
 * fourteenth day. Compare it with `calendarDay`.
 */
export function refundWindowLastDay(purchasedAtIso: string): Date {
  const lastDay = new Date(purchasedAtIso);
  lastDay.setDate(lastDay.getDate() + REFUND_WINDOW_DAYS);
  return lastDay;
}

/** A date as a sortable `YYYY-MM-DD`, with the time of day dropped. */
export function calendarDay(when: Date): string {
  const month = String(when.getMonth() + 1).padStart(2, "0");
  const day = String(when.getDate()).padStart(2, "0");
  return `${when.getFullYear()}-${month}-${day}`;
}
