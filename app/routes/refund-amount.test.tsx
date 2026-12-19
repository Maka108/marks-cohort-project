import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/db", () => import("~/test/db"));

import { eq } from "drizzle-orm";
import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import * as schema from "~/db/schema";
import { waitForNotifications } from "~/lib/notifications.server";
import { visit } from "~/test/browser";
import { db, resetTestDb } from "~/test/db";
import { fakeResend } from "~/test/resend";
import { seedBaseData } from "~/test/setup";
import * as coursePage from "./courses.$slug";
import * as refundRoute from "./courses.$slug.refund";
import * as settingsPage from "./settings";

const LIST_PRICE = 10000;
const NEW_LIST_PRICE = 15000;

let base: ReturnType<typeof seedBaseData>;
let resend: ReturnType<typeof fakeResend>;

beforeEach(() => {
  base = seedBaseData(resetTestDb());
  setCoursePrice(LIST_PRICE);
  resend = fakeResend();
});

afterEach(async () => {
  await waitForNotifications();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function setCoursePrice(price: number) {
  db
    .update(schema.courses)
    .set({ price })
    .where(eq(schema.courses.id, base.course.id))
    .run();
}

function buyCourse(purchase: { amountPaid: number; country: string }) {
  db
    .insert(schema.enrollments)
    .values({ userId: base.user.id, courseId: base.course.id })
    .run();
  db
    .insert(schema.purchases)
    .values({ userId: base.user.id, courseId: base.course.id, ...purchase })
    .run();
}

async function loadCoursePage() {
  const { loaderData } = await visit("/courses/:slug", coursePage, {
    url: "/courses/test-course",
    userId: base.user.id,
  });
  return loaderData;
}

function makeRefundRequest() {
  return visit("/courses/:slug/refund", refundRoute, {
    url: "/courses/test-course/refund",
    form: { reason: "It is not what I expected." },
    userId: base.user.id,
  });
}

async function renderSettings() {
  const { loaderData } = await visit("/settings", settingsPage, {
    url: "/settings",
    userId: base.user.id,
  });
  const Stub = createRoutesStub([
    {
      id: "settings",
      path: "/settings",
      // The component needs the route's typed props, so pass them explicitly.
      Component: () => (
        <settingsPage.default
          loaderData={loaderData}
          actionData={undefined}
          params={{}}
          matches={[] as never}
        />
      ),
    },
  ]);
  const html = renderToString(<Stub initialEntries={["/settings"]} />);
  return html.replace(/<!-- -->/g, "").replace(/<[^>]*>/g, " ");
}

describe("Refund amount after the course's price changes", () => {
  it("is what the Learner paid on the course page offer", async () => {
    buyCourse({ amountPaid: 10000, country: "US" });
    setCoursePrice(NEW_LIST_PRICE);

    const page = await loadCoursePage();

    expect(page.cancellation?.amount).toBe(10000);
  });

  it.each([
    { name: "without a country discount", country: "US", paid: 10000, shown: "$100.00" },
    { name: "with a country discount", country: "IN", paid: 4000, shown: "$40.00" },
  ])(
    "is what the Learner paid in the Refund request, $name",
    async ({ country, paid, shown }) => {
      buyCourse({ amountPaid: paid, country });
      setCoursePrice(NEW_LIST_PRICE);

      await makeRefundRequest();

      const [email] = await resend.emails();
      expect(email.text).toContain(shown);
    }
  );
});

describe("Pending Refund request on the settings page", () => {
  it("uses the glossary names and shows the amount the Learner paid", async () => {
    buyCourse({ amountPaid: 10000, country: "US" });
    await makeRefundRequest();
    setCoursePrice(NEW_LIST_PRICE);

    const text = await renderSettings();

    expect(text).toContain("Refund request");
    expect(text).toContain("Pending");
    expect(text).toContain("$100.00");
    expect(text).not.toMatch(/chargeback|raised/i);
  });
});
