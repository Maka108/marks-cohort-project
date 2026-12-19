import { eq } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { db } from "~/db";
import { courses, purchases, users } from "~/db/schema";
import {
  REFUND_COMPLETED_PERCENT_LIMIT,
  REFUND_WATCHED_HOURS_LIMIT,
  refundWindowLastDay,
} from "~/lib/refund-eligibility";
import { formatPrice } from "~/lib/utils";
import { notifyInBackground } from "./delivery.server";
import { formatDay } from "~/lib/format-day";
import { Receipt } from "./receipt";

function getPurchaseFacts(purchaseId: number) {
  const instructors = alias(users, "instructors");

  return db
    .select({
      learner: { id: users.id, email: users.email },
      courseTitle: courses.title,
      courseSlug: courses.slug,
      instructorName: instructors.name,
      amountPaid: purchases.amountPaid,
      purchasedAt: purchases.createdAt,
    })
    .from(purchases)
    .innerJoin(users, eq(purchases.userId, users.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .innerJoin(instructors, eq(courses.instructorId, instructors.id))
    .where(eq(purchases.id, purchaseId))
    .get();
}

/**
 * A Learner made a Purchase for themselves. Sends them one receipt, which
 * covers the Enrollment too.
 */
export function notifyPurchase({ purchaseId }: { purchaseId: number }) {
  notifyInBackground({ event: "purchase", recordId: purchaseId }, () => {
    const purchase = getPurchaseFacts(purchaseId);
    if (!purchase) throw new Error("Purchase not found");

    const amountPaid = formatPrice(purchase.amountPaid);
    const lastDay = formatDay(refundWindowLastDay(purchase.purchasedAt));

    return [
      {
        recipient: purchase.learner,
        compose: (linkTo) => ({
          subject: `Purchase: ${purchase.courseTitle}, ${amountPaid}`,
          body: (
            <Receipt
              preview="Receipt and course link"
              heading="Purchase"
              facts={[
                { label: "Course", value: purchase.courseTitle },
                { label: "Instructor", value: purchase.instructorName },
                {
                  label: "Date",
                  value: formatDay(new Date(purchase.purchasedAt)),
                },
                {
                  label: "Refund window",
                  value: `Open until the end of ${lastDay}`,
                },
              ]}
              total={{ label: "Paid", value: amountPaid }}
              link={{
                text: "Open the course",
                href: linkTo(`/courses/${purchase.courseSlug}`),
              }}
              footnote={`To make a Refund request, you must also have under ${REFUND_COMPLETED_PERCENT_LIMIT}% of the lessons completed and under ${REFUND_WATCHED_HOURS_LIMIT} hours watched.`}
            />
          ),
        }),
      },
    ];
  });
}
