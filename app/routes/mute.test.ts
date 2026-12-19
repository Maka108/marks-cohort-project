import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/db", () => import("~/test/db"));

import { eq } from "drizzle-orm";
import {
  comments,
  coupons,
  courses,
  enrollments,
  lessons,
  modules,
  UserRole,
  users,
} from "~/db/schema";
import { waitForNotifications } from "~/lib/notifications.server";
import { visit } from "~/test/browser";
import { db, resetTestDb } from "~/test/db";
import { fakeResend } from "~/test/resend";
import { seedBaseData } from "~/test/setup";
import * as lessonRoute from "./courses.$slug.lessons.$lessonId";
import * as purchaseRoute from "./courses.$slug.purchase";
import * as refundRoute from "./courses.$slug.refund";
import * as redeemRoute from "./redeem.$code";
import * as settingsRoute from "./settings";

let base: ReturnType<typeof seedBaseData>;
let resend: ReturnType<typeof fakeResend>;

beforeEach(() => {
  base = seedBaseData(resetTestDb());
  resend = fakeResend();
});

afterEach(async () => {
  await waitForNotifications();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Flips one switch on the settings page. */
function setMute(userId: number, type: string, muted: string) {
  return visit("/settings", settingsRoute, {
    url: "/settings",
    form: { intent: "set-mute", type, muted },
    userId,
  });
}

function addLesson(courseId: number) {
  const mod = db
    .insert(modules)
    .values({ courseId, title: "Module", position: 1 })
    .returning()
    .get();
  db.insert(enrollments).values({ userId: base.user.id, courseId }).run();
  return db
    .insert(lessons)
    .values({ moduleId: mod.id, title: "Closures", position: 1 })
    .returning()
    .get().id;
}

function postComment(
  userId: number,
  lessonId: number,
  form: Record<string, string>,
  slug = "test-course"
) {
  return visit("/courses/:slug/lessons/:lessonId", lessonRoute, {
    url: `/courses/${slug}/lessons/${lessonId}`,
    form: { intent: "create-comment", ...form },
    userId,
  });
}

/** Saves a question without going through a route, so nobody is emailed. */
function addQuestion(lessonId: number) {
  const { id } = db
    .insert(comments)
    .values({ lessonId, userId: base.user.id, body: "How?" })
    .returning()
    .get();
  return String(id);
}

describe("Muted replies", () => {
  it("stops the email for replies on any thread, until turned back on", async () => {
    const lessonId = addLesson(base.course.id);
    const threads = [addQuestion(lessonId), addQuestion(lessonId)];
    const replyTo = (parentId: string) =>
      postComment(base.instructor.id, lessonId, { parentId, body: "Like so" });

    const muted = await setMute(base.user.id, "reply", "true");
    expect(muted.actionData).toEqual({ success: true });
    for (const thread of threads) {
      const response = await replyTo(thread);
      expect(response.actionData).toEqual({ ok: true });
    }
    expect(await resend.emails()).toHaveLength(0);

    await setMute(base.user.id, "reply", "false");
    await replyTo(threads[0]);
    const emails = await resend.emails();
    expect(emails.map((email) => email.to)).toEqual(["test@example.com"]);
  });
});

describe("Muted new questions", () => {
  it("stops the email for questions on all of the Instructor's courses", async () => {
    const second = db
      .insert(courses)
      .values({ ...base.course, id: undefined, slug: "second-course" })
      .returning()
      .get();
    const firstLesson = addLesson(base.course.id);
    const secondLesson = addLesson(second.id);
    const ask = async () => {
      await postComment(base.user.id, firstLesson, { body: "How?" });
      await postComment(
        base.user.id,
        secondLesson,
        { body: "Why?" },
        "second-course"
      );
    };

    await setMute(base.instructor.id, "newQuestion", "true");
    await ask();
    expect(await resend.emails()).toHaveLength(0);

    await setMute(base.instructor.id, "newQuestion", "false");
    await ask();
    expect(await resend.emails()).toHaveLength(2);
  });

  it("leaves the Instructor's replies on", async () => {
    const lessonId = addLesson(base.course.id);
    const { id } = db
      .insert(comments)
      .values({ lessonId, userId: base.instructor.id, body: "Any thoughts?" })
      .returning()
      .get();

    await setMute(base.instructor.id, "newQuestion", "true");
    await postComment(base.user.id, lessonId, {
      parentId: String(id),
      body: "Yes",
    });

    const emails = await resend.emails();
    expect(emails.map((email) => email.to)).toEqual(["instructor@example.com"]);
  });
});

describe("Mute switches", () => {
  async function switches(userId: number) {
    const { loaderData } = await visit("/settings", settingsRoute, {
      url: "/settings",
      userId,
    });
    return loaderData.mutes;
  }

  it("shows an Instructor both, on by default", async () => {
    expect(await switches(base.instructor.id)).toEqual([
      { type: "newQuestion", muted: false },
      { type: "reply", muted: false },
    ]);
  });

  it.each([UserRole.Student, UserRole.Admin])(
    "shows someone with the %s role only replies, and refuses the other",
    async (role) => {
      db.update(users).set({ role }).where(eq(users.id, base.user.id)).run();

      const refused = await setMute(base.user.id, "newQuestion", "true");

      expect(refused.status).toBe(403);
      expect(await switches(base.user.id)).toEqual([
        { type: "reply", muted: false },
      ]);
      // Becoming an Instructor shows the switch, which the refusal left alone.
      db.update(users).set({ role: UserRole.Instructor }).run();
      expect(await switches(base.user.id)).toContainEqual({
        type: "newQuestion",
        muted: false,
      });
    }
  );

  it.each([
    ["purchase", "true"],
    ["reply", "maybe"],
  ])("rejects %s set to %s", async (type, muted) => {
    const response = await setMute(base.instructor.id, type, muted);

    expect(response.status).toBe(400);
    expect(await switches(base.instructor.id)).toEqual([
      { type: "newQuestion", muted: false },
      { type: "reply", muted: false },
    ]);
  });

  it("leaves the profile alone, and saving the profile leaves them alone", async () => {
    const { id } = base.instructor;
    const saveProfile = () =>
      visit("/settings", settingsRoute, {
        url: "/settings",
        form: { intent: "save-profile", name: "Sarah Chen", bio: "Teaches TS" },
        userId: id,
      });
    const settings = () =>
      visit("/settings", settingsRoute, { url: "/settings", userId: id });

    await saveProfile();
    await setMute(id, "newQuestion", "true");
    await setMute(id, "reply", "true");
    expect((await settings()).loaderData.user).toMatchObject({
      name: "Sarah Chen",
      bio: "Teaches TS",
    });

    expect((await saveProfile()).actionData).toEqual({ success: true });
    expect(await switches(id)).toEqual([
      { type: "newQuestion", muted: true },
      { type: "reply", muted: true },
    ]);
  });
});

describe("Mute", () => {
  it("counts when it is set after the reply but before the email goes", async () => {
    const lessonId = addLesson(base.course.id);
    const parentId = addQuestion(lessonId);
    // Holds back the background send until the timers run.
    vi.useFakeTimers({ toFake: ["setImmediate"] });

    await postComment(base.instructor.id, lessonId, {
      parentId,
      body: "Like so",
    });
    await setMute(base.user.id, "reply", "true");
    vi.runAllTimers();
    vi.useRealTimers();

    expect(await resend.emails()).toHaveLength(0);
  });

  it("doesn't stop emails about money and access", async () => {
    const addPerson = (email: string, role: UserRole) =>
      db.insert(users).values({ name: email, email, role }).returning().get();
    const buyer = addPerson("buyer@example.com", UserRole.Instructor);
    const claimer = addPerson("claimer@example.com", UserRole.Instructor);
    const admin = addPerson("admin@example.com", UserRole.Admin);
    for (const { id } of [buyer, claimer]) {
      await setMute(id, "newQuestion", "true");
      await setMute(id, "reply", "true");
    }
    await setMute(admin.id, "reply", "true");
    db.update(courses).set({ price: 4999 }).run();

    const purchase = (form: Record<string, string>) =>
      visit("/courses/:slug/purchase", purchaseRoute, {
        url: "/courses/test-course/purchase",
        form,
        userId: buyer.id,
      });
    await purchase({ intent: "confirm-purchase" });
    await visit("/courses/:slug/refund", refundRoute, {
      url: "/courses/test-course/refund",
      form: { reason: "It covers React less than I hoped." },
      userId: buyer.id,
    });
    await purchase({ intent: "confirm-team-purchase", quantity: "1" });
    const [seat] = db.select().from(coupons).all();
    await visit("/redeem/:code", redeemRoute, {
      url: `/redeem/${seat.code}`,
      form: { intent: "confirm-redeem" },
      userId: claimer.id,
    });

    const emails = await resend.emails();
    expect(
      emails.map(({ to, subject }) => `${to} ${subject.split(":")[0]}`).sort()
    ).toEqual([
      "admin@example.com Refund request, Pending",
      "buyer@example.com Purchase",
      "buyer@example.com Refund request, Pending",
      "buyer@example.com Team licence",
      "claimer@example.com Seat claimed",
    ]);
  });
});
