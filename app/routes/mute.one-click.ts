import { data, redirect } from "react-router";
import type { Route } from "./+types/mute.one-click";
import { readMuteLink } from "~/lib/mute-link.server";
import { setMute } from "~/lib/mute.server";

// The `List-Unsubscribe` address in emails. It has no page of its own, because
// a mail app expects an empty answer and a page's POST returns the page.

/** Someone opened the address in a browser. The Mute page asks them first. */
export function loader({ url }: Route.LoaderArgs) {
  return redirect(`/mute${url.search}`);
}

/** A mail app's unsubscribe button was pressed. */
export function action({ request, url }: Route.ActionArgs) {
  if (request.method !== "POST") {
    throw data("Method not allowed.", { status: 405 });
  }

  const { userId, type } = readMuteLink(url.searchParams);
  setMute(userId, type, true);
  return new Response(null, { status: 200 });
}
