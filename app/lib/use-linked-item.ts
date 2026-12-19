import { useEffect } from "react";

/**
 * Scrolls the element with this DOM id into view, for a link that names one
 * item on the page. Does nothing when the id is null or the item is gone.
 * Marking the item is up to the caller.
 */
export function useLinkedItem(id: string | null) {
  useEffect(() => {
    if (id === null) return;
    document.getElementById(id)?.scrollIntoView({ block: "center" });
  }, [id]);
}
