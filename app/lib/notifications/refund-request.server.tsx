import { eq } from "drizzle-orm";
import { db } from "~/db";
import { courses, purchases, refunds, UserRole, users } from "~/db/schema";
import { formatPrice } from "~/lib/utils";
import { notifyInBackground } from "./delivery.server";
import { formatDay } from "~/lib/format-day";
import { Receipt } from "./receipt";

function getRefundRequestFacts(refundRequestId: number) {
  const facts = db
    .select({
      learner: { id: users.id, name: users.name, email: users.email },
      courseTitle: courses.title,
      purchasedAt: purchases.createdAt,
      amountPaid: purchases.amountPaid,
      reason: refunds.reason,
    })
    .from(refunds)
    .innerJoin(purchases, eq(refunds.purchaseId, purchases.id))
    .innerJoin(users, eq(purchases.userId, users.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .where(eq(refunds.id, refundRequestId))
    .get();
  if (!facts) throw new Error("Refund request not found");

  return {
    learner: facts.learner,
    courseTitle: facts.courseTitle,
    purchasedOn: formatDay(new Date(facts.purchasedAt)),
    refundAmount: formatPrice(facts.amountPaid),
    reason: facts.reason,
  };
}

function getAdmins() {
  return db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.role, UserRole.Admin))
    .all();
}

/**
 * A Learner made a Refund request. Sends them a receipt for it, and tells
 * every Admin. The two are separate events, so a Learner who is also an Admin
 * gets both emails.
 */
export function notifyRefundRequest({
  refundRequestId,
}: {
  refundRequestId: number;
}) {
  notifyInBackground(
    { event: "refund-request-learner", recordId: refundRequestId },
    () => {
      const { learner, courseTitle, purchasedOn, refundAmount } =
        getRefundRequestFacts(refundRequestId);

      return [
        {
          recipient: learner,
          compose: (linkTo) => ({
            subject: `Refund request, Pending: ${courseTitle}`,
            body: (
              <Receipt
                preview="Waiting for an Admin's decision"
                heading="Refund request"
                facts={[
                  {
                    label: "Status",
                    value: "Pending, waiting for an Admin's decision",
                  },
                  { label: "Course", value: courseTitle },
                  { label: "Purchased", value: purchasedOn },
                  { label: "Your Enrollment", value: "Unchanged while Pending" },
                ]}
                total={{ label: "Refund amount", value: refundAmount }}
                link={{
                  text: "View it in your settings",
                  href: linkTo("/settings"),
                }}
              />
            ),
          }),
        },
      ];
    }
  );

  notifyInBackground(
    { event: "refund-request-admin", recordId: refundRequestId },
    () => {
      const { learner, courseTitle, purchasedOn, refundAmount, reason } =
        getRefundRequestFacts(refundRequestId);

      return getAdmins().map((admin) => ({
        recipient: admin,
        compose: (linkTo) => ({
          subject: `Refund request, Pending: ${learner.name}, ${refundAmount}`,
          body: (
            <Receipt
              preview={courseTitle}
              heading="Refund request"
              facts={[
                { label: "Learner", value: `${learner.name}, ${learner.email}` },
                { label: "Course", value: courseTitle },
                { label: "Purchased", value: purchasedOn },
                { label: "Reason", value: reason },
              ]}
              total={{ label: "Refund amount", value: refundAmount }}
              link={{
                text: "See the Refund request",
                href: linkTo(`/admin/refund-requests?request=${refundRequestId}`),
              }}
            />
          ),
        }),
      }));
    }
  );
}
