import {
  createStaticHandler,
  isRouteErrorResponse,
  type ActionFunction,
  type LoaderFunction,
} from "react-router";
import { setCurrentUserId } from "~/lib/session";

/** What a test may take from a route module. */
type RouteModule = { action?: unknown; loader?: unknown };

type Visit = {
  /**
   * The address to open, query string included. A link pressed inside Cadence
   * fetches "/page.data?_routes=…" instead, and that works here too.
   */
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
export async function visit(path: string, route: RouteModule, visit: Visit) {
  const result = await toHandler(path, route).query(await toRequest(visit), {
    normalizePath: toPagePath,
  });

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

/**
 * Calls a resource route, one with no page, and returns its raw response. An
 * error the route throws comes back as a response with that status.
 */
export async function callResource(
  path: string,
  route: RouteModule,
  visit: Visit
): Promise<Response> {
  try {
    return await toHandler(path, route).queryRoute(await toRequest(visit));
  } catch (thrown) {
    if (thrown instanceof Response) return thrown;
    if (isRouteErrorResponse(thrown)) {
      return Response.json(thrown.data, { status: thrown.status });
    }
    throw thrown;
  }
}

/** The page's own path, which the live server works out in the same way. */
function toPagePath(request: Request) {
  const { pathname, searchParams } = new URL(request.url);
  searchParams.delete("_routes");
  const search = searchParams.toString();
  return {
    pathname: pathname.replace(/\.data$/, ""),
    search: search && `?${search}`,
    hash: "",
  };
}

async function toRequest({ url, form, userId, country }: Visit) {
  const headers = new Headers();
  if (userId !== undefined) headers.set("Cookie", await sessionCookie(userId));
  if (country) headers.set("CF-IPCountry", country);

  return new Request(new URL(url, ORIGIN), {
    method: form ? "POST" : "GET",
    headers,
    body: form ? new URLSearchParams(form) : undefined,
  });
}

function toHandler(path: string, route: RouteModule) {
  // Each route types its own params, which the router's general types can't
  // express. The router fills them in from `path`, exactly as it does live.
  return createStaticHandler([
    {
      id: "route",
      path,
      action: route.action as ActionFunction | undefined,
      loader: route.loader as LoaderFunction | undefined,
    },
  ]);
}
