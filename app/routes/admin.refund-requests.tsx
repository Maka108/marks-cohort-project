import { data, isRouteErrorResponse, Link } from "react-router";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { AlertTriangle, Inbox } from "lucide-react";
import type { Route } from "./+types/admin.refund-requests";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { db } from "~/db";
import {
  courses,
  purchases,
  refunds,
  RefundStatus,
  UserRole,
  users,
} from "~/db/schema";
import { redirectToLogin } from "~/lib/login-redirect";
import { getCurrentUserId } from "~/lib/session";
import { useLinkedItem } from "~/lib/use-linked-item";
import { cn, formatPrice } from "~/lib/utils";

// A link that names no real request still opens the page, so a bad value is
// treated as no value.
const searchSchema = z.object({
  request: z.coerce.number().int().positive().nullable().catch(null),
});

function getUserById(id: number) {
  return db.select().from(users).where(eq(users.id, id)).get();
}

function getPendingRefundRequests() {
  return db
    .select({
      id: refunds.id,
      learnerName: users.name,
      learnerEmail: users.email,
      courseTitle: courses.title,
      refundAmount: purchases.amountPaid,
      purchasedAt: purchases.createdAt,
      requestedAt: refunds.requestedAt,
      reason: refunds.reason,
    })
    .from(refunds)
    .innerJoin(purchases, eq(refunds.purchaseId, purchases.id))
    .innerJoin(users, eq(purchases.userId, users.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .where(eq(refunds.status, RefundStatus.Requested))
    .orderBy(asc(refunds.requestedAt), asc(refunds.id))
    .all();
}

export function meta() {
  return [
    { title: "Refund requests — Cadence" },
    { name: "description", content: "Refund requests waiting for a decision" },
  ];
}

export async function loader({ request, url }: Route.LoaderArgs) {
  const currentUserId = await getCurrentUserId(request);

  if (!currentUserId) throw redirectToLogin(request);

  const currentUser = getUserById(currentUserId);

  if (!currentUser || currentUser.role !== UserRole.Admin) {
    throw data("Only admins can access this page.", { status: 403 });
  }

  const search = searchSchema.parse({
    request: url.searchParams.get("request"),
  });
  const refundRequests = getPendingRefundRequests();
  const linkedRequest = refundRequests.find((r) => r.id === search.request);

  return { refundRequests, linkedRequestId: linkedRequest?.id ?? null };
}

function refundRequestElementId(id: number) {
  return `refund-request-${id}`;
}

// Fixed locale and time zone, so the server and the browser agree on the day.
function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default function AdminRefundRequests({
  loaderData,
}: Route.ComponentProps) {
  const { refundRequests, linkedRequestId } = loaderData;

  useLinkedItem(
    linkedRequestId === null ? null : refundRequestElementId(linkedRequestId)
  );

  return (
    <div className="mx-auto max-w-4xl p-6 lg:p-8">
      <nav className="mb-6 text-sm text-muted-foreground">
        <Link to="/" className="hover:text-foreground">
          Home
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">Refund requests</span>
      </nav>

      <div className="mb-8">
        <h1 className="text-3xl font-bold">Refund requests</h1>
        <p className="mt-1 text-muted-foreground">
          Every Pending Refund request, oldest first. Decisions can't be made in
          Cadence yet, but you can email the Learner.
        </p>
      </div>

      {refundRequests.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <Inbox className="mx-auto mb-3 size-8 text-muted-foreground/50" />
            <p className="text-muted-foreground">
              No Refund requests are Pending.
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-4">
          {refundRequests.map((refundRequest) => {
            const isLinked = refundRequest.id === linkedRequestId;

            return (
              <li
                key={refundRequest.id}
                id={refundRequestElementId(refundRequest.id)}
                className="scroll-mt-6"
                aria-current={isLinked ? "true" : undefined}
              >
                <Card
                  className={cn(isLinked && "bg-primary/5 ring-2 ring-primary")}
                >
                  <CardContent>
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <h2 className="font-semibold">
                          {refundRequest.learnerName}
                        </h2>
                        <a
                          href={`mailto:${refundRequest.learnerEmail}`}
                          className="break-all text-sm text-muted-foreground hover:text-foreground hover:underline"
                        >
                          {refundRequest.learnerEmail}
                        </a>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-semibold">
                          {formatPrice(refundRequest.refundAmount)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Refund amount
                        </p>
                      </div>
                    </div>

                    <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
                      <div>
                        <dt className="text-muted-foreground">Course</dt>
                        <dd>{refundRequest.courseTitle}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Purchase date</dt>
                        <dd>{formatDay(refundRequest.purchasedAt)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Request date</dt>
                        <dd>{formatDay(refundRequest.requestedAt)}</dd>
                      </div>
                      <div className="sm:col-span-3">
                        <dt className="text-muted-foreground">Reason</dt>
                        <dd className="whitespace-pre-wrap break-words">
                          {refundRequest.reason}
                        </dd>
                      </div>
                    </dl>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "Something went wrong";
  let message = "An unexpected error occurred while loading Refund requests.";

  if (isRouteErrorResponse(error)) {
    if (error.status === 403) {
      title = "Access denied";
      message = typeof error.data === "string" ? error.data : "Only admins can access this page.";
    } else {
      title = `Error ${error.status}`;
      message = typeof error.data === "string" ? error.data : error.statusText;
    }
  }

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="text-center">
        <AlertTriangle className="mx-auto mb-4 size-12 text-muted-foreground" />
        <h1 className="mb-2 text-2xl font-bold">{title}</h1>
        <p className="mb-6 text-muted-foreground">{message}</p>
        <div className="flex items-center justify-center gap-3">
          <Link to="/">
            <Button>Go Home</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
