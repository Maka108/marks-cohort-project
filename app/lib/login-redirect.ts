import { redirect } from "react-router";

/**
 * Sends a signed-out visitor to login, which returns them to this address,
 * query string included. Callers throw the result.
 */
export function redirectToLogin(request: Request): Response {
  const url = new URL(request.url);

  // In-app navigations fetch "<page>.data?_routes=...". Return people to the
  // page itself, not to that data address.
  const pathname = url.pathname.replace(/\.data$/, "");
  url.searchParams.delete("_routes");

  const destination = pathname + url.search;
  return redirect(`/login?redirectTo=${encodeURIComponent(destination)}`);
}
