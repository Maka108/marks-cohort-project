import { beforeEach, describe, expect, it, vi } from "vitest";
import { RouterContextProvider } from "react-router";
import {
  courses,
  purchases,
  refunds,
  RefundStatus,
  UserRole,
  users,
} from "~/db/schema";
import { setCurrentUserId } from "~/lib/session";
import { createTestDb, seedBaseData } from "~/test/setup";

const database = vi.hoisted(() => ({
  current: undefined as unknown,
}));

vi.mock("~/db", () => ({
  get db() {
    return database.current;
  },
}));

import { loader } from "./admin.refund-requests";

const PAGE = "http://localhost:3000/admin/refund-requests";

let testDb: ReturnType<typeof createTestDb>;
let base: ReturnType<typeof seedBaseData>;
let adminId: number;

beforeEach(() => {
  testDb = createTestDb();
  database.current = testDb;
  base = seedBaseData(testDb);
  adminId = testDb
    .insert(users)
    .values({
      name: "Test Admin",
      email: "admin@example.com",
      role: UserRole.Admin,
    })
    .returning()
    .get().id;
});

async function visit(address: string, signedInAs: number | null) {
  const headers = new Headers();
  if (signedInAs !== null) {
    const cookie = await setCurrentUserId(new Request(PAGE), signedInAs);
    headers.set("Cookie", cookie.split(";")[0]);
  }
  return loader({
    request: new Request(address, { headers }),
    url: new URL(address),
    params: {},
    pattern: "/admin/refund-requests",
    context: new RouterContextProvider(),
  });
}

async function visitRefused(address: string, signedInAs: number | null) {
  try {
    await visit(address, signedInAs);
  } catch (thrown) {
    return thrown;
  }
  throw new Error("Expected the page to refuse the visit.");
}

function addRefundRequest(values: {
  requestedAt: string;
  status?: RefundStatus;
  reason?: string;
  amountPaid?: number;
  purchasedAt?: string;
}) {
  const purchase = testDb
    .insert(purchases)
    .values({
      userId: base.user.id,
      courseId: base.course.id,
      amountPaid: values.amountPaid ?? 4900,
      createdAt: values.purchasedAt ?? "2026-01-01T09:00:00.000Z",
    })
    .returning()
    .get();

  return testDb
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
      requestedAt: "2026-01-05T10:00:00.000Z",
      purchasedAt: "2026-01-02T09:00:00.000Z",
      amountPaid: 1234,
      reason: "Too advanced for me.",
    });
    // The list price moves after the Purchase; what the Learner paid doesn't.
    testDb.update(courses).set({ price: 9900 }).run();

    const { refundRequests } = await visit(PAGE, adminId);

    expect(refundRequests).toEqual([
      {
        id,
        learnerName: "Test User",
        learnerEmail: "test@example.com",
        courseTitle: "Test Course",
        refundAmount: 1234,
        purchasedAt: "2026-01-02T09:00:00.000Z",
        requestedAt: "2026-01-05T10:00:00.000Z",
        reason: "Too advanced for me.",
      },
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

    const { refundRequests } = await visit(PAGE, adminId);

    expect(refundRequests.map((r) => r.id)).toEqual([oldest, middle, newest]);
  });

  it("opens with an empty list when nothing is Pending", async () => {
    const { refundRequests } = await visit(PAGE, adminId);

    expect(refundRequests).toEqual([]);
  });

  it("refuses a signed-in person who isn't an Admin", async () => {
    for (const person of [base.user, base.instructor]) {
      expect(await visitRefused(PAGE, person.id)).toMatchObject({
        init: { status: 403 },
      });
    }
  });

  it("sends a signed-out visitor to login, returning to the full address", async () => {
    const response = await visitRefused(`${PAGE}?request=7&from=email`, null);

    if (!(response instanceof Response)) throw new Error("Not a redirect.");
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("Location") ?? "", PAGE);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("redirectTo")).toBe(
      "/admin/refund-requests?request=7&from=email"
    );
  });

  it("returns to the page itself when the visit was a client-side navigation", async () => {
    const response = await visitRefused(
      `${PAGE}.data?request=7&_routes=routes%2Fadmin.refund-requests`,
      null
    );

    if (!(response instanceof Response)) throw new Error("Not a redirect.");
    const location = new URL(response.headers.get("Location") ?? "", PAGE);
    expect(location.searchParams.get("redirectTo")).toBe(
      "/admin/refund-requests?request=7"
    );
  });

  it("marks the Refund request the link names", async () => {
    addRefundRequest({ requestedAt: "2026-01-01T00:00:00.000Z" });
    const named = addRefundRequest({ requestedAt: "2026-02-01T00:00:00.000Z" });

    const page = await visit(`${PAGE}?request=${named}`, adminId);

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
      const page = await visit(`${PAGE}?request=${value}`, adminId);

      expect(page.linkedRequestId).toBeNull();
      expect(page.refundRequests.map((r) => r.id)).toEqual([pending]);
    }
  });
});
