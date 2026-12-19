/** A date as emails show it, such as "19 December 2026". */
export function formatEmailDate(when: Date) {
  return when.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
