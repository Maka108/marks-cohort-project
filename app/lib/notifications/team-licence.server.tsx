import { eq } from "drizzle-orm";
import { db } from "~/db";
import { coupons, courses, purchases, users } from "~/db/schema";
import { formatPrice } from "~/lib/utils";
import { notifyInBackground } from "./delivery.server";
import { formatEmailDate } from "./format";
import { Receipt } from "./receipt";

function getTeamLicenceFacts(purchaseId: number) {
  const purchase = db
    .select({
      buyer: { id: users.id, email: users.email },
      courseTitle: courses.title,
      amountPaid: purchases.amountPaid,
      purchasedAt: purchases.createdAt,
    })
    .from(purchases)
    .innerJoin(users, eq(purchases.userId, users.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .where(eq(purchases.id, purchaseId))
    .get();
  if (!purchase) throw new Error("Purchase not found");

  // A Seat is stored as a coupon.
  const seats = db
    .select({ id: coupons.id })
    .from(coupons)
    .where(eq(coupons.purchaseId, purchaseId))
    .all().length;
  if (seats === 0) throw new Error("Purchase has no Seats");

  return { ...purchase, seats };
}

/** Someone bought a Team licence. Sends the buyer one receipt. */
export function notifyTeamLicence({ purchaseId }: { purchaseId: number }) {
  notifyInBackground({ event: "team-licence", recordId: purchaseId }, () => {
    const licence = getTeamLicenceFacts(purchaseId);
    const amountPaid = formatPrice(licence.amountPaid);
    const seatCount = `${licence.seats} ${licence.seats === 1 ? "Seat" : "Seats"}`;

    return [
      {
        recipient: licence.buyer,
        compose: (linkTo) => ({
          subject: `Team licence: ${licence.courseTitle}, ${seatCount}, ${amountPaid}`,
          body: (
            <Receipt
              preview="Receipt and Seat codes"
              heading="Team licence"
              facts={[
                { label: "Course", value: licence.courseTitle },
                { label: "Seats", value: String(licence.seats) },
                {
                  label: "Price per Seat",
                  value: formatPrice(licence.amountPaid / licence.seats),
                },
                {
                  label: "Date",
                  value: formatEmailDate(new Date(licence.purchasedAt)),
                },
              ]}
              total={{ label: "Paid", value: amountPaid }}
              link={{
                text: "Open your team page for the Seat codes",
                href: linkTo("/team"),
              }}
            />
          ),
        }),
      },
    ];
  });
}
