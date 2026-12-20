import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/db", () => import("~/test/db"));

import * as schema from "~/db/schema";
import { visit } from "~/test/browser";
import { db, resetTestDb } from "~/test/db";
import { seedBaseData } from "~/test/setup";
import * as lessonRoute from "./courses.$slug.lessons.$lessonId";
import * as loginRoute from "./login";
import * as signupRoute from "./signup";

let learnerId: number;
let lessonId: number;
let otherLessonId: number;

beforeEach(() => {
  const { user, course } = seedBaseData(resetTestDb());
  learnerId = user.id;

  const mod = db
    .insert(schema.modules)
    .values({ courseId: course.id, title: "Module", position: 1 })
    .returning()
    .get();
  const addLesson = (title: string, position: number) =>
    db
      .insert(schema.lessons)
      .values({ moduleId: mod.id, title, position })
      .returning()
      .get().id;
  lessonId = addLesson("Lesson one", 1);
  otherLessonId = addLesson("Lesson two", 2);

  db
    .insert(schema.enrollments)
    .values({ userId: learnerId, courseId: course.id })
    .run();
});

function lessonPath(query = "") {
  return `/courses/test-course/lessons/${lessonId}${query}`;
}

function openLesson(url: string, userId?: number) {
  return visit("/courses/:slug/lessons/:lessonId", lessonRoute, {
    url,
    userId,
  });
}

async function redirectFrom(result: ReturnType<typeof visit>) {
  const { status, location } = await result;
  expect(status).toBe(302);
  return new URL(location ?? "", "http://localhost");
}

describe("a signed-out visit to a lesson", () => {
  it("goes to login and keeps the full address when it names a comment", async () => {
    const path = lessonPath("?comment=7&from=email");

    const location = await redirectFrom(openLesson(path));

    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("redirectTo")).toBe(path);
  });

  it("keeps the page's address when it comes from a link inside Cadence", async () => {
    const path = lessonPath("?comment=7");

    const location = await redirectFrom(
      openLesson(
        `/courses/test-course/lessons/${lessonId}.data?comment=7&_routes=routes%2Flesson`
      )
    );

    expect(location.searchParams.get("redirectTo")).toBe(path);
  });

  it.each(["", "?comment=", "?comment=abc", "?from=email"])(
    "shows the preview when it names no comment (%s)",
    async (query) => {
      const { status, loaderData } = await openLesson(lessonPath(query));

      expect(status).toBe(200);
      expect(loaderData.lesson.id).toBe(lessonId);
      expect(loaderData.canViewContent).toBe(false);
      expect(loaderData.comments).toEqual([]);
    }
  );
});

describe("logging in on the way to a comment", () => {
  it("returns to the full address after login", async () => {
    const path = lessonPath("?comment=7&from=email");
    const login = await redirectFrom(openLesson(path));

    const destination = await redirectFrom(
      visit("/login", loginRoute, {
        url: login.pathname + login.search,
        form: { email: "test@example.com" },
      })
    );

    expect(destination.pathname + destination.search).toBe(path);
  });

  it("returns to the full address after signing up instead", async () => {
    const path = lessonPath("?comment=7&from=email");
    const login = await redirectFrom(openLesson(path));

    const destination = await redirectFrom(
      visit("/signup", signupRoute, {
        url: `/signup${login.search}`,
        form: { name: "New Learner", email: "new@example.com" },
      })
    );

    expect(destination.pathname + destination.search).toBe(path);
  });
});

describe("a signed-in visit to a lesson", () => {
  function addComment(
    values: Partial<typeof schema.comments.$inferInsert> = {}
  ) {
    return db
      .insert(schema.comments)
      .values({ lessonId, userId: learnerId, body: "How?", ...values })
      .returning()
      .get().id;
  }

  async function linkedComment(query: string) {
    const { status, loaderData } = await openLesson(
      lessonPath(query),
      learnerId
    );
    expect(status).toBe(200);
    expect(loaderData.lesson.id).toBe(lessonId);
    return loaderData.linkedCommentId;
  }

  it("links to a question", async () => {
    const question = addComment();

    expect(await linkedComment(`?comment=${question}`)).toBe(question);
  });

  it("links to a reply", async () => {
    const reply = addComment({ parentId: addComment() });

    expect(await linkedComment(`?comment=${reply}`)).toBe(reply);
  });

  it("opens normally when the comment is missing", async () => {
    addComment();

    expect(await linkedComment("?comment=999")).toBeNull();
  });

  it("opens normally when the comment is on another lesson", async () => {
    const elsewhere = addComment({ lessonId: otherLessonId });

    expect(await linkedComment(`?comment=${elsewhere}`)).toBeNull();
  });

  it("opens normally when the comment was deleted, even if its replies remain", async () => {
    const deleted = addComment({ deletedAt: "2026-01-01T00:00:00.000Z" });
    addComment({ parentId: deleted });

    expect(await linkedComment(`?comment=${deleted}`)).toBeNull();
  });

  it("opens normally without a comment in the address", async () => {
    addComment();

    expect(await linkedComment("")).toBeNull();
  });
});
