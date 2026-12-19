/**
 * A date as Cadence shows it, such as "19 December 2026". Call it on the server
 * only: it uses the server's own day, the one the Refund window is counted in,
 * and a browser elsewhere could name another.
 */
export function formatDay(when: Date) {
  return when.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
