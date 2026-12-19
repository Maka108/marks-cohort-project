import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/db", () => import("~/test/db"));

import { eq } from "drizzle-orm";
import { courses, purchases, refunds, UserRole, users } from "~/db/schema";
import { waitForNotifications } from "~/lib/notifications.server";
import { visit } from "~/test/browser";
import { db, resetTestDb } from "~/test/db";
import { fakeResend } from "~/test/resend";
import { seedBaseData } from "~/test/setup";
import * as refundRoute from "./courses.$slug.refund";

const REASON = "It covers React less than I hoped.";

let base: ReturnType<typeof seedBaseData>;
let resend: ReturnType<typeof fakeResend>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 19, 12) });
  base = seedBaseData(resetTestDb());
  db.insert(purchases)
    .values({
      userId: base.user.id,
      courseId: base.course.id,
      amountPaid: 4999,
      country: "US",
      createdAt: new Date(2026, 11, 14, 12).toISOString(),
    })
    .run();
  // The list price moved after the Purchase.
  db.update(courses).set({ price: 8000 }).run();
  resend = fakeResend();
});

afterEach(async () => {
  await waitForNotifications();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function addAdmin(name: string, email: string) {
  db.insert(users).values({ name, email, role: UserRole.Admin }).run();
}

function makeRefundRequest(reason = REASON) {
  return visit("/courses/:slug/refund", refundRoute, {
    url: "/courses/test-course/refund",
    form: { reason },
    userId: base.user.id,
  });
}

async function emailsTo(address: string) {
  return (await resend.emails()).filter((email) => email.to === address);
}

describe("Refund request Notifications", () => {
  it("sends the Learner one receipt that says the request is Pending", async () => {
    const response = await makeRefundRequest();

    expect(response.location).toBe("/settings");
    const emails = await emailsTo("test@example.com");
    expect(emails).toHaveLength(1);
    const [email] = emails;
    expect(email.from).toBe(
      '"Cadence Notifications" <hello@notifications.cadence.test>'
    );
    expect(email.reply_to).toBe("support@cadence.test");
    expect(email.subject).toBe("Refund request, Pending: Test Course");
    expect(email.html).toMatch(
      /<a href="https:\/\/cadence\.test\/settings"[^>]*>View it in your settings<\/a>/
    );
    for (const fact of [
      "Pending",
      "Test Course",
      "14 December 2026",
      "Your Enrollment",
      "Unchanged",
      "$49.99",
    ]) {
      expect(email.text).toContain(fact);
    }
    expect(email.text).not.toContain("$80.00");
    expect(email.text).not.toMatch(/email you|hear from us|let you know/i);
  });

  it("sends every Admin a separate email with what they need to decide", async () => {
    addAdmin("Alex Admin", "alex@example.com");
    addAdmin("Bea Admin", "bea@example.com");

    await makeRefundRequest();

    const emails = await resend.emails();
    expect(emails.map((email) => email.to).sort()).toEqual([
      "alex@example.com",
      "bea@example.com",
      "test@example.com",
    ]);
    for (const address of ["alex@example.com", "bea@example.com"]) {
      const [email] = await emailsTo(address);
      expect(email.from).toBe(
        '"Cadence Notifications" <hello@notifications.cadence.test>'
      );
      expect(email.subject).toBe("Refund request, Pending: Test User, $49.99");
      expect(email.html).toMatch(
        /<a href="https:\/\/cadence\.test\/admin\/refund-requests\?request=1"[^>]*>See the Refund request<\/a>/
      );
      for (const fact of [
        "Test User",
        "test@example.com",
        "Test Course",
        "14 December 2026",
        "$49.99",
        REASON,
      ]) {
        expect(email.text).toContain(fact);
      }
      expect(email.text).not.toContain("$80.00");
    }
  });

  it("sends a Learner who is also an Admin both emails", async () => {
    db.update(users)
      .set({ role: UserRole.Admin })
      .where(eq(users.id, base.user.id))
      .run();

    await makeRefundRequest();

    const emails = await emailsTo("test@example.com");
    expect(emails.map((email) => email.subject).sort()).toEqual([
      "Refund request, Pending: Test Course",
      "Refund request, Pending: Test User, $49.99",
    ]);
  });

  it("keeps the Learner's name and reason out of the markup and headers", async () => {
    addAdmin("Alex Admin", "alex@example.com");
    db.update(users)
      .set({ name: "<b>Ann</b>\r\nBcc: e@x.test" })
      .where(eq(users.id, base.user.id))
      .run();

    await makeRefundRequest('<img src=x onerror="alert(1)"> <a href="//x">Hi</a>');

    const [email] = await emailsTo("alex@example.com");
    expect(email.subject).toBe(
      "Refund request, Pending: <b>Ann</b> Bcc: e@x.test, $49.99"
    );
    expect(email.html).not.toMatch(/<img|<b>|<a href="\/\/x/);
    expect(email.text).toContain('<img src=x onerror="alert(1)">');
  });

  it("sends nothing for an invalid or ineligible Refund request", async () => {
    addAdmin("Alex Admin", "alex@example.com");

    const reasonTooShort = await makeRefundRequest("No");
    expect(reasonTooShort.status).toBe(400);
    expect(await resend.emails()).toHaveLength(0);

    db.update(purchases)
      .set({ createdAt: new Date(2026, 10, 1, 12).toISOString() })
      .run();
    const tooLate = await makeRefundRequest();
    expect(tooLate.status).toBe(403);
    expect(await resend.emails()).toHaveLength(0);
    expect(db.select().from(refunds).all()).toHaveLength(0);
  });

  it("sends nothing more for a repeated Refund request", async () => {
    await makeRefundRequest();
    const repeat = await makeRefundRequest();

    expect(repeat.status).toBe(409);
    expect(await resend.emails()).toHaveLength(1);
  });

  it("still saves the Refund request when the emails can't be sent", async () => {
    addAdmin("Alex Admin", "alex@example.com");
    const logError = vi.spyOn(console, "error").mockReturnValue();
    vi.stubEnv("EMAIL_FROM", "");

    const response = await makeRefundRequest();
    await waitForNotifications();

    expect(response.location).toBe("/settings");
    expect(db.select().from(refunds).all()).toHaveLength(1);
    const messages = logError.mock.calls.flat().join("\n");
    expect(messages).toContain("record=1 recipient=test@example.com");
    expect(messages).toContain("record=1 recipient=alex@example.com");
  });
});
