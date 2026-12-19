import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/db", () => import("~/test/db"));

import {
  courses,
  purchases,
  refunds,
  RefundStatus,
  UserRole,
  users,
} from "~/db/schema";
import { visit } from "~/test/browser";
import { db, resetTestDb } from "~/test/db";
import { seedBaseData } from "~/test/setup";
import * as refundRequestsRoute from "./admin.refund-requests";

const PAGE = "/admin/refund-requests";

let base: ReturnType<typeof seedBaseData>;
let adminId: number;

beforeEach(() => {
  base = seedBaseData(resetTestDb());
  adminId = db
    .insert(users)
    .values({
      name: "Test Admin",
      email: "admin@example.com",
      role: UserRole.Admin,
    })
    .returning()
    .get().id;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function openPage(url: string, userId?: number) {
  return visit(PAGE, refundRequestsRoute, { url, userId });
}

async function openAsAdmin(url = PAGE) {
  const { status, loaderData } = await openPage(url, adminId);
  expect(status).toBe(200);
  return loaderData;
}

/** The ids of the listed Refund requests, in the order the page shows them. */
function listedIds(page: { refundRequests: { id: number }[] }) {
  return page.refundRequests.map((refundRequest) => refundRequest.id);
}

function loginDestination(location: string | null) {
  const login = new URL(location ?? "", "http://localhost");
  expect(login.pathname).toBe("/login");
  return login.searchParams.get("redirectTo");
}

function addRefundRequest(values: {
  requestedAt: string;
  status?: RefundStatus;
  reason?: string;
  amountPaid?: number;
  purchasedAt?: string;
}) {
  const purchase = db
    .insert(purchases)
    .values({
      userId: base.user.id,
      courseId: base.course.id,
      amountPaid: values.amountPaid ?? 4900,
      createdAt: values.purchasedAt ?? "2026-01-01T09:00:00.000Z",
    })
    .returning()
    .get();

  return db
    .insert(refunds)
    .values({
      purchaseId: purchase.id,
      status: values.status ?? RefundStatus.Requested,
      reason: values.reason ?? "Not what I expected.",
      requestedAt: values.requestedAt,
    })
    .returning()
    .get().id;
}

describe("Admin Refund requests page", () => {
  it("shows an Admin the details of a Pending Refund request", async () => {
    const id = addRefundRequest({
      requestedAt: new Date(2026, 0, 5, 10).toISOString(),
      purchasedAt: new Date(2026, 0, 2, 9).toISOString(),
      amountPaid: 1234,
      reason: "Too advanced for me.",
    });
    // The list price moves after the Purchase; what the Learner paid doesn't.
    db.update(courses).set({ price: 9900 }).run();

    const { refundRequests } = await openAsAdmin();

    expect(refundRequests).toEqual([
      {
        id,
        learnerName: "Test User",
        learnerEmail: "test@example.com",
        courseTitle: "Test Course",
        refundAmount: 1234,
        purchasedOn: "2 January 2026",
        requestedOn: "5 January 2026",
        reason: "Too advanced for me.",
      },
    ]);
  });

  it("shows dates as the day it was where the server is, as the emails do", async () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    addRefundRequest({
      purchasedAt: "2026-01-02T20:00:00.000Z",
      requestedAt: "2026-01-05T20:00:00.000Z",
    });

    const { refundRequests } = await openAsAdmin();

    expect(refundRequests).toMatchObject([
      { purchasedOn: "3 January 2026", requestedOn: "6 January 2026" },
    ]);
  });

  it("lists only Pending Refund requests, oldest first", async () => {
    const newest = addRefundRequest({ requestedAt: "2026-03-01T00:00:00.000Z" });
    const oldest = addRefundRequest({ requestedAt: "2026-01-01T00:00:00.000Z" });
    const middle = addRefundRequest({ requestedAt: "2026-02-01T00:00:00.000Z" });
    addRefundRequest({
      requestedAt: "2025-12-01T00:00:00.000Z",
      status: RefundStatus.Approved,
    });
    addRefundRequest({
      requestedAt: "2025-12-02T00:00:00.000Z",
      status: RefundStatus.Declined,
    });

    const page = await openAsAdmin();

    expect(listedIds(page)).toEqual([oldest, middle, newest]);
  });

  it("opens with an empty list when nothing is Pending", async () => {
    const { refundRequests } = await openAsAdmin();

    expect(refundRequests).toEqual([]);
  });

  it("refuses a signed-in person who isn't an Admin", async () => {
    for (const person of [base.user, base.instructor]) {
      const response = await openPage(PAGE, person.id);

      expect(response.status).toBe(403);
      expect(response.loaderData).toBeUndefined();
    }
  });

  it("sends a signed-out visitor to login, returning to the full address", async () => {
    const response = await openPage(`${PAGE}?request=7&from=email`);

    expect(response.status).toBe(302);
    expect(loginDestination(response.location)).toBe(
      "/admin/refund-requests?request=7&from=email"
    );
  });

  it("returns to the page itself when the visit was a client-side navigation", async () => {
    const response = await openPage(
      `${PAGE}.data?request=7&_routes=routes%2Fadmin.refund-requests`
    );

    expect(response.status).toBe(302);
    expect(loginDestination(response.location)).toBe(
      "/admin/refund-requests?request=7"
    );
  });

  it("marks the Refund request the link names", async () => {
    addRefundRequest({ requestedAt: "2026-01-01T00:00:00.000Z" });
    const named = addRefundRequest({ requestedAt: "2026-02-01T00:00:00.000Z" });

    const page = await openAsAdmin(`${PAGE}?request=${named}`);

    expect(page.linkedRequestId).toBe(named);
  });

  it("opens normally when the link names a request that isn't listed", async () => {
    const pending = addRefundRequest({
      requestedAt: "2026-01-01T00:00:00.000Z",
    });
    const declined = addRefundRequest({
      requestedAt: "2026-01-02T00:00:00.000Z",
      status: RefundStatus.Declined,
    });

    for (const value of [String(declined), "9999", "nonsense", ""]) {
      const page = await openAsAdmin(`${PAGE}?request=${value}`);

      expect(page.linkedRequestId).toBeNull();
      expect(listedIds(page)).toEqual([pending]);
    }
  });
});
