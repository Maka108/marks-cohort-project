import {
  createStaticHandler,
  type ActionFunction,
  type LoaderFunction,
} from "react-router";
import { setCurrentUserId } from "~/lib/session";

/** What a test may take from a route module. */
type RouteModule = { action?: unknown; loader?: unknown };

type Visit = {
  /** The address to open, query string included. */
  url: string;
  /** Sent as a form POST. Leave out for a GET. */
  form?: Record<string, string>;
  /** Who is signed in. Leave out for a signed-out visitor. */
  userId?: number;
  /** The country Cloudflare reports for the visitor. */
  country?: string;
};

const ORIGIN = "http://localhost:5173";

async function sessionCookie(userId: number) {
  const setCookie = await setCurrentUserId(new Request(ORIGIN), userId);
  return setCookie.split(";")[0];
}

/**
 * Opens a real route the way a browser would, through React Router's own
 * handler. `path` is the route's pattern from `app/routes.ts`.
 *
 * Returns what the visitor gets: a redirect's `location`, or a status with the
 * loader's and action's data.
 */
export async function visit(
  path: string,
  route: RouteModule,
  { url, form, userId, country }: Visit
) {
  const headers = new Headers();
  if (userId !== undefined) headers.set("Cookie", await sessionCookie(userId));
  if (country) headers.set("CF-IPCountry", country);

  // Each route types its own params, which the router's general types can't
  // express. The router fills them in from `path`, exactly as it does live.
  const handler = createStaticHandler([
    {
      id: "route",
      path,
      action: route.action as ActionFunction | undefined,
      loader: route.loader as LoaderFunction | undefined,
    },
  ]);

  const result = await handler.query(
    new Request(new URL(url, ORIGIN), {
      method: form ? "POST" : "GET",
      headers,
      body: form ? new URLSearchParams(form) : undefined,
    })
  );

  if (result instanceof Response) {
    return { status: result.status, location: result.headers.get("Location") };
  }

  return {
    status: result.statusCode,
    location: null,
    actionData: result.actionData?.route,
    loaderData: result.loaderData.route,
    error: result.errors?.route,
  };
}
