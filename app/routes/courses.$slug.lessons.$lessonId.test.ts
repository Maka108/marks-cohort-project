import { beforeEach, describe, expect, it, vi } from "vitest";
import { RouterContextProvider } from "react-router";
import * as schema from "~/db/schema";
import { createTestDb, seedBaseData } from "~/test/setup";
import { setCurrentUserId } from "~/lib/session";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import { loader } from "./courses.$slug.lessons.$lessonId";
import { action as loginAction } from "./login";
import { action as signupAction } from "./signup";

const ORIGIN = "http://localhost:3000";

let learnerId: number;
let lessonId: number;
let otherLessonId: number;

beforeEach(() => {
  testDb = createTestDb();
  const { user, course } = seedBaseData(testDb);
  learnerId = user.id;

  const mod = testDb
    .insert(schema.modules)
    .values({ courseId: course.id, title: "Module", position: 1 })
    .returning()
    .get();
  const addLesson = (title: string, position: number) =>
    testDb
      .insert(schema.lessons)
      .values({ moduleId: mod.id, title, position })
      .returning()
      .get().id;
  lessonId = addLesson("Lesson one", 1);
  otherLessonId = addLesson("Lesson two", 2);

  testDb
    .insert(schema.enrollments)
    .values({ userId: learnerId, courseId: course.id })
    .run();
});

function lessonPath(query = "") {
  return `/courses/test-course/lessons/${lessonId}${query}`;
}

async function signedInAs(userId: number) {
  const cookie = await setCurrentUserId(new Request(ORIGIN), userId);
  return { Cookie: cookie.split(";")[0] };
}

function visit(
  path: string,
  { headers, requestPath = path }: { headers?: HeadersInit; requestPath?: string } = {}
) {
  return loader({
    request: new Request(ORIGIN + requestPath, { headers }),
    url: new URL(ORIGIN + path),
    params: { slug: "test-course", lessonId: String(lessonId) },
    pattern: "/courses/:slug/lessons/:lessonId",
    context: new RouterContextProvider(),
  });
}

async function redirectFrom(result: Promise<unknown>) {
  const thrown = await result.then(
    () => undefined,
    (error: unknown) => error
  );
  if (!(thrown instanceof Response)) throw new Error("Expected a redirect");
  expect(thrown.status).toBe(302);
  return new URL(thrown.headers.get("Location") ?? "", ORIGIN);
}

describe("a signed-out visit to a lesson", () => {
  it("goes to login and keeps the full address when it names a comment", async () => {
    const path = lessonPath("?comment=7&from=email");

    const location = await redirectFrom(visit(path));

    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("redirectTo")).toBe(path);
  });

  it("keeps the page's address when it comes from a link inside Cadence", async () => {
    const path = lessonPath("?comment=7");

    const location = await redirectFrom(
      visit(path, {
        requestPath: `/courses/test-course/lessons/${lessonId}.data?comment=7&_routes=routes%2Flesson`,
      })
    );

    expect(location.searchParams.get("redirectTo")).toBe(path);
  });

  it.each(["", "?comment=", "?comment=abc", "?from=email"])(
    "shows the preview when it names no comment (%s)",
    async (query) => {
      const result = await visit(lessonPath(query));

      expect(result.lesson.id).toBe(lessonId);
      expect(result.canViewContent).toBe(false);
      expect(result.comments).toEqual([]);
    }
  );
});

describe("logging in on the way to a comment", () => {
  function submit(path: string, fields: Record<string, string>) {
    return {
      request: new Request(ORIGIN + path, {
        method: "POST",
        body: new URLSearchParams(fields),
      }),
      url: new URL(ORIGIN + path),
      params: {},
      context: new RouterContextProvider(),
    };
  }

  it("returns to the full address after login", async () => {
    const path = lessonPath("?comment=7&from=email");
    const login = await redirectFrom(visit(path));

    const destination = await redirectFrom(
      loginAction({
        ...submit(login.pathname + login.search, { email: "test@example.com" }),
        pattern: "/login",
      })
    );

    expect(destination.pathname + destination.search).toBe(path);
  });

  it("returns to the full address after signing up instead", async () => {
    const path = lessonPath("?comment=7&from=email");
    const login = await redirectFrom(visit(path));

    const destination = await redirectFrom(
      signupAction({
        ...submit(`/signup${login.search}`, {
          name: "New Learner",
          email: "new@example.com",
        }),
        pattern: "/signup",
      })
    );

    expect(destination.pathname + destination.search).toBe(path);
  });
});

describe("a signed-in visit to a lesson", () => {
  function addComment(
    values: Partial<typeof schema.comments.$inferInsert> = {}
  ) {
    return testDb
      .insert(schema.comments)
      .values({ lessonId, userId: learnerId, body: "How?", ...values })
      .returning()
      .get().id;
  }

  async function linkedComment(query: string) {
    const headers = await signedInAs(learnerId);
    const result = await visit(lessonPath(query), { headers });
    expect(result.lesson.id).toBe(lessonId);
    return result.linkedCommentId;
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
