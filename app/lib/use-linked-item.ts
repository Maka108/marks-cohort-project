import { useEffect } from "react";

/**
 * Scrolls the element with this DOM id into view when the page opens on it.
 * Callers mark the element themselves. Pass null when nothing is linked.
 */
export function useLinkedItem(id: string | null) {
  useEffect(() => {
    if (id === null) return;
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [id]);
}
