import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/db", () => import("~/test/db"));
vi.mock("react-email", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-email")>();
  return { ...original, render: vi.fn(original.render) };
});

import { eq } from "drizzle-orm";
import { render } from "react-email";
import { Resend } from "resend";
import { courses, enrollments, purchases, users } from "~/db/schema";
import { waitForNotifications } from "~/lib/notifications.server";
import { visit } from "~/test/browser";
import { db, resetTestDb } from "~/test/db";
import { fakeResend, TEST_SETTINGS } from "~/test/resend";
import { seedBaseData } from "~/test/setup";
import * as purchaseRoute from "./courses.$slug.purchase";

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

/** Skips every `setTimeout` pause, so a retry doesn't slow the tests down. */
function skipPauses() {
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout"],
    now: new Date(),
  });
  vi.setTimerTickMode("nextTimerAsync");
}

function buy(options: { country?: string; intent?: string } = {}) {
  return visit("/courses/:slug/purchase", purchaseRoute, {
    url: "/courses/test-course/purchase",
    form: { intent: options.intent ?? "confirm-purchase" },
    userId: base.user.id,
    country: options.country,
  });
}

describe("Purchase Notification", () => {
  it("sends the Learner one receipt that links to the course", async () => {
    const response = await buy();

    expect(response.location).toBe("/courses/test-course/welcome");
    const emails = await resend.emails();
    expect(emails).toHaveLength(1);
    const [email] = emails;
    expect(email.to).toBe("test@example.com");
    expect(email.from).toBe(
      '"Cadence Notifications" <hello@notifications.cadence.test>'
    );
    expect(email.reply_to).toBe("support@cadence.test");
    expect(email.subject).toBe("Purchase: Test Course, $49.99");
    expect(email.html).toMatch(
      /<a href="https:\/\/cadence\.test\/courses\/test-course"[^>]*>Open the course<\/a>/
    );
    for (const fact of [
      "Test Course",
      "Test Instructor",
      "19 December 2026",
      "Open until the end of 2 January 2027",
      "under half of the lessons completed",
      "under two hours watched",
      "$49.99",
      "https://cadence.test/courses/test-course",
    ]) {
      expect(email.text).toContain(fact);
    }
  });

  it("shows what the Learner paid after a country discount", async () => {
    await buy({ country: "IN" });

    const [email] = await resend.emails();
    expect(email.subject).toBe("Purchase: Test Course, $25.00");
    expect(email.text).toContain("$25.00");
    expect(email.text).not.toContain("$49.99");
  });

  it("moves the page on while the email is still being sent", async () => {
    let answerResend = (_response: Response) => {};
    resend.respond.mockReturnValueOnce(
      new Promise((resolve) => {
        answerResend = resolve;
      })
    );

    const response = await buy();
    await vi.waitFor(() => expect(resend.respond).toHaveBeenCalled());

    expect(response.location).toBe("/courses/test-course/welcome");
    answerResend(Response.json({ id: "email_1" }));
  });

  it("keeps untrusted names and titles out of the markup and headers", async () => {
    db.update(courses)
      .set({
        title: '<img src=x onerror="alert(1)">\r\nBcc: "evil" <e@x.test>',
      })
      .run();
    db.update(users)
      .set({ name: 'Ann "<b>Boss</b>"\nO\'Neil' })
      .where(eq(users.id, base.instructor.id))
      .run();

    await buy();

    const [email] = await resend.emails();
    expect(email.to).toBe("test@example.com");
    expect(email.from).toBe(
      '"Cadence Notifications" <hello@notifications.cadence.test>'
    );
    expect(email.subject).toBe(
      'Purchase: <img src=x onerror="alert(1)"> Bcc: "evil" <e@x.test>, $49.99'
    );
    expect(email.html).not.toMatch(/<img|<b>|<e@x/);
    expect(email.text).toContain('<img src=x onerror="alert(1)">');
    expect(email.text).toContain('Ann "<b>Boss</b>" O\'Neil');
  });

  it("sends nothing for a repeated Purchase", async () => {
    await buy();
    const repeat = await buy();

    expect(repeat.location).toBe("/courses/test-course");
    expect(await resend.emails()).toHaveLength(1);
  });

  it("sends nothing for a Purchase that fails", async () => {
    const rejected = await buy({ intent: "nonsense" });
    const signedOut = await visit("/courses/:slug/purchase", purchaseRoute, {
      url: "/courses/test-course/purchase",
      form: { intent: "confirm-purchase" },
    });

    expect(rejected.status).toBe(400);
    expect(signedOut.status).toBe(401);
    expect(await resend.emails()).toHaveLength(0);
  });

  describe("when the email can't be sent", () => {
    const faults: [string, () => void, string][] = [
      [
        "Resend answers with an error",
        () =>
          resend.respond.mockImplementation(async () =>
            Response.json(
              { name: "validation_error", message: "Bad address" },
              { status: 422 }
            )
          ),
        "validation_error",
      ],
      [
        "Resend can't be reached",
        () => resend.respond.mockRejectedValue(new TypeError("fetch failed")),
        "Resend",
      ],
      [
        "a setting is missing",
        () => vi.stubEnv("EMAIL_FROM", ""),
        "EMAIL_FROM",
      ],
      [
        "the template throws",
        () =>
          vi.mocked(render).mockRejectedValueOnce(new Error("Bad template")),
        "Bad template",
      ],
      [
        "the API key is malformed",
        () => vi.stubEnv("RESEND_API_KEY", "re_secret\nvalue"),
        "[RESEND_API_KEY]",
      ],
    ];

    it.each(faults)(
      "still saves the Purchase and logs an error: %s",
      async (_name, breakSending, reason) => {
        const logError = vi.spyOn(console, "error").mockReturnValue();
        skipPauses();
        breakSending();

        const response = await buy();
        await waitForNotifications();

        expect(response.location).toBe("/courses/test-course/welcome");
        expect(db.select().from(purchases).all()).toHaveLength(1);
        expect(db.select().from(enrollments).all()).toHaveLength(1);
        expect(logError).toHaveBeenCalledOnce();
        const [message] = logError.mock.calls[0];
        expect(message).toContain(
          "event=purchase record=1 recipient=test@example.com"
        );
        expect(message).toContain(reason);
        expect(message).not.toMatch(/re_test_key|re_secret/);
      }
    );
  });

  describe("when Resend has a brief fault", () => {
    it("pauses, then sends once more with the same idempotency key", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const logError = vi.spyOn(console, "error").mockReturnValue();
      const firstTry = new Promise<void>((resolve) => {
        resend.respond.mockImplementationOnce(async () => {
          resolve();
          throw new TypeError("fetch failed");
        });
      });

      const response = await buy();
      await firstTry;
      await vi.advanceTimersByTimeAsync(100);

      expect(response.location).toBe("/courses/test-course/welcome");
      expect(resend.respond).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(5000);
      const [first, second, ...others] = await resend.emails();
      expect(others).toHaveLength(0);
      expect(first.requestHeaders.get("Idempotency-Key")).toBe(
        `purchase/1/${base.user.id}`
      );
      expect(second.requestHeaders.get("Idempotency-Key")).toBe(
        `purchase/1/${base.user.id}`
      );
      expect(second.html).toBe(first.html);
      expect(logError).not.toHaveBeenCalled();
    });

    const briefFaults: [string, () => Promise<Response>][] = [
      [
        "a 5xx from Resend",
        async () =>
          Response.json(
            {
              statusCode: 500,
              name: "internal_server_error",
              message: "An unexpected error occurred",
            },
            { status: 500 }
          ),
      ],
      [
        "a 5xx page from a gateway",
        async () => new Response("<h1>Bad gateway</h1>", { status: 502 }),
      ],
      [
        "a 5xx that doesn't name its error",
        async () =>
          Response.json({ message: "Service unavailable" }, { status: 503 }),
      ],
      [
        "the rate limit",
        async () =>
          Response.json(
            {
              statusCode: 429,
              name: "rate_limit_exceeded",
              message: "Too many requests",
            },
            { status: 429 }
          ),
      ],
      [
        "a network fault",
        async () => {
          throw new TypeError("fetch failed");
        },
      ],
    ];

    it.each(briefFaults)(
      "gives up after one retry, logs it and keeps the Purchase: %s",
      async (_name, fault) => {
        skipPauses();
        const logError = vi.spyOn(console, "error").mockReturnValue();
        resend.respond.mockImplementation(fault);

        const response = await buy();

        expect(response.location).toBe("/courses/test-course/welcome");
        expect(await resend.emails()).toHaveLength(2);
        expect(db.select().from(purchases).all()).toHaveLength(1);
        expect(logError).toHaveBeenCalledOnce();
        expect(logError.mock.calls[0][0]).toContain(
          "event=purchase record=1 recipient=test@example.com"
        );
      }
    );

    // The SDK catches network faults today, so only a stand-in can throw one.
    it("retries a fault the SDK throws instead of returning", async () => {
      skipPauses();
      const logError = vi.spyOn(console, "error").mockReturnValue();
      vi.spyOn(Resend.prototype, "post").mockRejectedValueOnce(
        new TypeError("fetch failed")
      );

      await buy();

      expect(await resend.emails()).toHaveLength(1);
      expect(logError).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["daily_quota_exceeded", 429],
    ["monthly_quota_exceeded", 429],
    ["validation_error", 422],
    ["invalid_idempotent_request", 409],
  ])("logs %s without a retry", async (name, statusCode) => {
    skipPauses();
    const logError = vi.spyOn(console, "error").mockReturnValue();
    resend.respond.mockImplementation(async () =>
      Response.json(
        { statusCode, name, message: "Not today" },
        { status: statusCode }
      )
    );

    const response = await buy();

    expect(response.location).toBe("/courses/test-course/welcome");
    expect(await resend.emails()).toHaveLength(1);
    expect(logError).toHaveBeenCalledOnce();
    expect(logError.mock.calls[0][0]).toContain(
      `event=purchase record=1 recipient=test@example.com: Resend: ${name}`
    );
  });

  it("only logs the email unless real sending is turned on", async () => {
    const log = vi.spyOn(console, "log").mockReturnValue();
    for (const name of Object.keys(TEST_SETTINGS)) vi.stubEnv(name, undefined);

    const response = await buy();
    await waitForNotifications();

    expect(response.location).toBe("/courses/test-course/welcome");
    expect(resend.fetch).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledOnce();
    const [message] = log.mock.calls[0];
    expect(message).toContain("To: test@example.com");
    expect(message).toContain("Subject: Purchase: Test Course, $49.99");
    expect(message).toContain("http://localhost:5173/courses/test-course");
  });
});
