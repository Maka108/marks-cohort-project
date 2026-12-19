import { eq } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { db } from "~/db";
import { coupons, courses, users } from "~/db/schema";
import { notifyInBackground } from "./delivery.server";
import { formatEmailDate } from "./format";
import { Receipt } from "./receipt";

function getClaimFacts(couponId: number) {
  const instructors = alias(users, "instructors");

  return db
    .select({
      learner: { id: users.id, email: users.email },
      courseTitle: courses.title,
      courseSlug: courses.slug,
      instructorName: instructors.name,
      claimedAt: coupons.redeemedAt,
    })
    .from(coupons)
    .innerJoin(users, eq(coupons.redeemedByUserId, users.id))
    .innerJoin(courses, eq(coupons.courseId, courses.id))
    .innerJoin(instructors, eq(courses.instructorId, instructors.id))
    .where(eq(coupons.id, couponId))
    .get();
}

/**
 * A Learner Claimed a Seat. Sends them one receipt. The buyer of the Team
 * licence gets nothing, so a big team doesn't flood their inbox.
 */
export function notifyClaim({ couponId }: { couponId: number }) {
  notifyInBackground({ event: "claim", recordId: couponId }, () => {
    const claim = getClaimFacts(couponId);
    if (!claim?.claimedAt) throw new Error("Claimed Seat not found");
    const claimedOn = formatEmailDate(new Date(claim.claimedAt));

    return [
      {
        recipient: claim.learner,
        compose: (linkTo) => ({
          subject: `Seat claimed: ${claim.courseTitle}`,
          body: (
            <Receipt
              preview="Your Enrollment has started"
              heading="Seat claimed"
              facts={[
                { label: "Course", value: claim.courseTitle },
                { label: "Instructor", value: claim.instructorName },
                { label: "Claimed", value: claimedOn },
                {
                  label: "Cost to you",
                  value: "None. Your Seat is part of a Team licence.",
                },
              ]}
              link={{
                text: "Open the course",
                href: linkTo(`/courses/${claim.courseSlug}`),
              }}
            />
          ),
        }),
      },
    ];
  });
}
