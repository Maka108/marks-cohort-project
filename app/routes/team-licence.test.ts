import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/db", () => import("~/test/db"));

import { coupons, courses, enrollments, UserRole, users } from "~/db/schema";
import { waitForNotifications } from "~/lib/notifications.server";
import { visit } from "~/test/browser";
import { db, resetTestDb } from "~/test/db";
import { fakeResend } from "~/test/resend";
import { seedBaseData } from "~/test/setup";
import * as purchaseRoute from "./courses.$slug.purchase";
import * as redeemRoute from "./redeem.$code";
import * as teamRoute from "./team";

let base: ReturnType<typeof seedBaseData>;
let resend: ReturnType<typeof fakeResend>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 19, 12) });
  base = seedBaseData(resetTestDb());
  db.update(courses).set({ price: 4999 }).run();
  resend = fakeResend();
});

afterEach(async () => {
  await waitForNotifications();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** The base user buys a Team licence. */
function buySeats(quantity: string, country?: string) {
  return visit("/courses/:slug/purchase", purchaseRoute, {
    url: "/courses/test-course/purchase?mode=team",
    form: { intent: "confirm-team-purchase", quantity },
    userId: base.user.id,
    country,
  });
}

/** The base user buys one Seat. Returns its code and a colleague to Claim it. */
async function buySeatForColleague(country?: string) {
  await buySeats("1", country);
  const [seat] = db.select().from(coupons).all();
  const colleague = db
    .insert(users)
    .values({
      name: "Liam Thompson",
      email: "liam@example.com",
      role: UserRole.Student,
    })
    .returning()
    .get();
  return { code: seat.code, colleague };
}

function claim(code: string, userId: number, country?: string) {
  return visit("/redeem/:code", redeemRoute, {
    url: `/redeem/${code}`,
    form: { intent: "confirm-redeem" },
    userId,
    country,
  });
}

async function claimEmails() {
  const emails = await resend.emails();
  return emails.filter((email) => !email.subject.startsWith("Team licence"));
}

describe("Team licence Notification", () => {
  it("sends the buyer one receipt that links to their team page", async () => {
    const response = await buySeats("5");

    expect(response.location).toBe("/team");
    const emails = await resend.emails();
    expect(emails).toHaveLength(1);
    const [email] = emails;
    expect(email.to).toBe("test@example.com");
    expect(email.from).toBe(
      '"Cadence Notifications" <hello@notifications.cadence.test>'
    );
    expect(email.subject).toBe("Team licence: Test Course, 5 Seats, $249.95");
    expect(email.html).toMatch(
      /<a href="https:\/\/cadence\.test\/team"[^>]*>Open your team page for the Seat codes<\/a>/
    );
    expect(email.text).toMatch(/Course\s+Test Course/);
    expect(email.text).toMatch(/Seats\s+5\s/);
    expect(email.text).toMatch(/Price per Seat\s+\$49\.99/);
    expect(email.text).toMatch(/Date\s+19 December 2026/);
    expect(email.text).toMatch(/Paid\s+\$249\.95/);
  });
  it("shows what the buyer paid per Seat after a country discount", async () => {
    await buySeats("2", "IN");

    const [email] = await resend.emails();
    expect(email.subject).toBe("Team licence: Test Course, 2 Seats, $50.00");
    expect(email.text).toMatch(/Price per Seat\s+\$25\.00/);
    expect(email.text).not.toContain("$49.99");
  });

  it("counts only the Seats on this Team licence", async () => {
    await buySeats("3");
    await buySeats("1");

    const emails = await resend.emails();
    expect(emails.map((email) => email.subject)).toEqual([
      "Team licence: Test Course, 3 Seats, $149.97",
      "Team licence: Test Course, 1 Seat, $49.99",
    ]);
  });

  it("sends nothing for a Team licence with no Seats", async () => {
    const response = await buySeats("0");

    expect(response.status).toBe(400);
    expect(await resend.emails()).toHaveLength(0);
  });
});

describe("Claim Notification", () => {
  it("sends one receipt to the Learner who Claimed, and none to the buyer", async () => {
    const { code, colleague } = await buySeatForColleague();
    vi.setSystemTime(new Date(2026, 11, 21, 12));

    const response = await claim(code, colleague.id);

    expect(response.location).toBe("/courses/test-course/welcome");
    const emails = await claimEmails();
    expect(emails).toHaveLength(1);
    const [email] = emails;
    expect(email.to).toBe("liam@example.com");
    expect(email.from).toBe(
      '"Cadence Notifications" <hello@notifications.cadence.test>'
    );
    expect(email.subject).toBe("Seat claimed: Test Course");
    expect(email.html).toMatch(
      /<a href="https:\/\/cadence\.test\/courses\/test-course"[^>]*>Open the course<\/a>/
    );
    expect(email.text).toMatch(/Course\s+Test Course/);
    expect(email.text).toMatch(/Instructor\s+Test Instructor/);
    expect(email.text).toMatch(/Claimed\s+21 December 2026/);
    expect(email.text).toMatch(/Cost to you\s+None/);
    expect(email.text).not.toContain("$");
  });
  it("sends nothing when the Seat is already Claimed", async () => {
    const { code, colleague } = await buySeatForColleague();
    await claim(code, colleague.id);

    const response = await claim(code, base.user.id);

    expect(response.status).toBe(400);
    expect(await claimEmails()).toHaveLength(1);
  });

  it("sends nothing when the Learner is already enrolled", async () => {
    const { code, colleague } = await buySeatForColleague();
    db.insert(enrollments)
      .values({ userId: colleague.id, courseId: base.course.id })
      .run();

    const response = await claim(code, colleague.id);

    expect(response.status).toBe(400);
    expect(await claimEmails()).toHaveLength(0);
  });

  it("sends nothing when the Learner is in the wrong country", async () => {
    const { code, colleague } = await buySeatForColleague("IN");

    const response = await claim(code, colleague.id, "US");

    expect(response.status).toBe(400);
    expect(await claimEmails()).toHaveLength(0);
  });
});

describe("team page", () => {
  it("sends a signed-out visitor to login and back to the full address", async () => {
    const response = await visit("/team", teamRoute, {
      url: "/team?course=1&from=email",
    });

    expect(response.status).toBe(302);
    expect(response.location).toBe(
      "/login?redirectTo=%2Fteam%3Fcourse%3D1%26from%3Demail"
    );
  });
});
