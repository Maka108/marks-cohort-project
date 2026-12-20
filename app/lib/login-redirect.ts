import { redirect } from "react-router";

/**
 * Sends a signed-out visitor to login, which returns them to the address they
 * asked for, query string included. Callers throw the result.
 */
export function redirectToLogin(request: Request): Response {
  const url = new URL(request.url);

  // On a client-side navigation React Router fetches "/page.data?_routes=…".
  // Returning there would show raw data, so rebuild the page's own address.
  const pathname = url.pathname.replace(/\/_\.data$/, "/").replace(/\.data$/, "");
  url.searchParams.delete("_routes");

  const destination = pathname + url.search;
  return redirect(`/login?redirectTo=${encodeURIComponent(destination)}`);
}
