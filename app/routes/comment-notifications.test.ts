import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/db", () => import("~/test/db"));

import { eq } from "drizzle-orm";
import {
  comments,
  enrollments,
  lessons,
  modules,
  users,
  UserRole,
} from "~/db/schema";
import { waitForNotifications } from "~/lib/notifications.server";
import { visit } from "~/test/browser";
import { db, resetTestDb } from "~/test/db";
import { fakeResend } from "~/test/resend";
import { seedBaseData } from "~/test/setup";
import * as lessonRoute from "./courses.$slug.lessons.$lessonId";
import * as questionsRoute from "./instructor.questions";

let base: ReturnType<typeof seedBaseData>;
let resend: ReturnType<typeof fakeResend>;
let lessonId: number;

beforeEach(() => {
  base = seedBaseData(resetTestDb());
  const mod = db
    .insert(modules)
    .values({ courseId: base.course.id, title: "Module", position: 1 })
    .returning()
    .get();
  lessonId = db
    .insert(lessons)
    .values({ moduleId: mod.id, title: "Closures", position: 1 })
    .returning()
    .get().id;
  enroll(base.user.id);
  resend = fakeResend();
});

afterEach(async () => {
  await waitForNotifications();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function enroll(userId: number) {
  db.insert(enrollments).values({ userId, courseId: base.course.id }).run();
}

function addUser(name: string, role = UserRole.Student) {
  const email = `${name.toLowerCase().replaceAll(" ", ".")}@example.com`;
  return db.insert(users).values({ name, email, role }).returning().get();
}

function postOnLesson(userId: number, form: Record<string, string>) {
  return visit("/courses/:slug/lessons/:lessonId", lessonRoute, {
    url: `/courses/test-course/lessons/${lessonId}`,
    form: { intent: "create-comment", ...form },
    userId,
  });
}

function replyOnQuestionsPage(userId: number, form: Record<string, string>) {
  return visit("/instructor/questions", questionsRoute, {
    url: "/instructor/questions",
    form: { intent: "reply", ...form },
    userId,
  });
}

/** Saves a comment without going through a route, so nobody is emailed. */
function addComment(values: Partial<typeof comments.$inferInsert> = {}) {
  return db
    .insert(comments)
    .values({ lessonId, userId: base.user.id, body: "How?", ...values })
    .returning()
    .get().id;
}

describe("New question Notification", () => {
  it("sends the Instructor the full question, with a link to it", async () => {
    // An earlier comment, so the question's id differs from the lesson's.
    addComment();

    const response = await postOnLesson(base.user.id, {
      body: "Why does this log 3?\n\nI expected:\n0, 1, 2",
    });

    expect(response.actionData).toEqual({ ok: true });
    const emails = await resend.emails();
    expect(emails).toHaveLength(1);
    const [email] = emails;
    expect(email.to).toBe("instructor@example.com");
    expect(email.from).toBe(
      '"Test User via Cadence" <hello@notifications.cadence.test>'
    );
    expect(email.reply_to).toBe("support@cadence.test");
    expect(email.subject).toBe('Question on "Closures"');
    expect(email.html).toMatch(
      /<a href="https:\/\/cadence\.test\/courses\/test-course\/lessons\/1\?comment=2"[^>]*>Answer on the lesson page<\/a>/
    );
    expect(email.text).toContain("Hi Test Instructor,");
    expect(email.text).toContain(
      "Why does this log 3?\n\nI expected:\n0, 1, 2"
    );
    expect(email.html).toContain("I expected:<br/>0, 1, 2");
    expect(email.text).toContain(
      "https://cadence.test/courses/test-course/lessons/1?comment=2"
    );
    expect(email.text).toContain(
      "Replying to this email won't reach Test User."
    );
    expect(JSON.stringify(email)).not.toContain("test@example.com");
  });

  it("sends nothing for a question by the course's Instructor", async () => {
    const response = await postOnLesson(base.instructor.id, { body: "Hm?" });

    expect(response.actionData).toEqual({ ok: true });
    expect(await resend.emails()).toHaveLength(0);
  });

  it("sends nothing for a question by an Admin", async () => {
    const admin = addUser("Ada Admin", UserRole.Admin);

    const response = await postOnLesson(admin.id, { body: "Hm?" });

    expect(response.actionData).toEqual({ ok: true });
    expect(await resend.emails()).toHaveLength(0);
  });

  it("is sent when an Instructor asks on someone else's course", async () => {
    const visitor = addUser("Ivy Instructor", UserRole.Instructor);
    enroll(visitor.id);

    await postOnLesson(visitor.id, { body: "How?" });

    const emails = await resend.emails();
    expect(emails.map((email) => email.to)).toEqual(["instructor@example.com"]);
  });
});

describe("Reply Notification", () => {
  const replyPages = [
    [
      "the lesson page",
      (userId: number, questionId: number, body: string) =>
        postOnLesson(userId, { parentId: String(questionId), body }),
    ],
    [
      "the questions page",
      (userId: number, questionId: number, body: string) =>
        replyOnQuestionsPage(userId, { commentId: String(questionId), body }),
    ],
  ] as const;

  it.each(replyPages)(
    "sends whoever asked the full reply, written on %s",
    async (_page, reply) => {
      const bystander = addUser("Bea Bystander");
      const questionId = addComment();
      addComment({ userId: bystander.id, parentId: questionId });

      const response = await reply(
        base.instructor.id,
        questionId,
        "Use let.\n\nvar is shared:\nsee MDN"
      );

      expect(response.actionData).toEqual({ ok: true });
      const emails = await resend.emails();
      expect(emails).toHaveLength(1);
      const [email] = emails;
      expect(email.to).toBe("test@example.com");
      expect(email.from).toBe(
        '"Test Instructor via Cadence" <hello@notifications.cadence.test>'
      );
      expect(email.reply_to).toBe("support@cadence.test");
      expect(email.subject).toBe('Re: your question on "Closures"');
      expect(email.html).toMatch(
        /<a href="https:\/\/cadence\.test\/courses\/test-course\/lessons\/1\?comment=3"[^>]*>See it on the lesson page<\/a>/
      );
      expect(email.text).toContain("Hi Test User,");
      expect(email.text).toContain("Use let.\n\nvar is shared:\nsee MDN");
      expect(email.text).toContain(
        "Replying to this email won't reach Test Instructor."
      );
      expect(JSON.stringify(email)).not.toContain("instructor@example.com");
    }
  );

  it("goes to whoever asked when another Learner replies", async () => {
    const other = addUser("Bea Learner");
    enroll(other.id);
    const questionId = addComment();

    await postOnLesson(other.id, { parentId: String(questionId), body: "Me" });

    const emails = await resend.emails();
    expect(emails.map((email) => email.to)).toEqual(["test@example.com"]);
  });

  it("sends nothing for a reply to your own question", async () => {
    const asked = addComment();
    const instructorAsked = addComment({ userId: base.instructor.id });

    const onLesson = await postOnLesson(base.user.id, {
      parentId: String(asked),
      body: "Solved it",
    });
    const onQuestions = await replyOnQuestionsPage(base.instructor.id, {
      commentId: String(instructorAsked),
      body: "Solved it",
    });

    expect(onLesson.actionData).toEqual({ ok: true });
    expect(onQuestions.actionData).toEqual({ ok: true });
    expect(await resend.emails()).toHaveLength(0);
  });
});

describe("either Notification", () => {
  it("keeps an untrusted name, title and comment out of the markup and headers", async () => {
    db.update(users)
      .set({ name: 'Eve" <eve@x.test>,\r\nBcc: \\"<b>v</b>' })
      .where(eq(users.id, base.user.id))
      .run();
    db.update(lessons).set({ title: 'A "<i>b</i>"\r\nBcc: v@x.test' }).run();

    await postOnLesson(base.user.id, {
      body: '<img src=x onerror="alert(1)">\r\n<script>x</script>\n**bold** &amp; [a](http://b.test)',
    });

    const [email] = await resend.emails();
    expect(email.to).toBe("instructor@example.com");
    expect(email.from).toBe(
      '"Eve eve@x.test, Bcc: bv/b via Cadence" <hello@notifications.cadence.test>'
    );
    expect(email.subject).toBe('Question on "A "<i>b</i>" Bcc: v@x.test"');
    expect(email.html).not.toMatch(
      /<img|<script|<b>|<i>|<eve|<strong|b\.test"/
    );
    expect(email.text).toContain(
      '<img src=x onerror="alert(1)">\n<script>x</script>\n**bold** &amp; [a](http://b.test)'
    );
  });

  it("carries the longest comment in full", async () => {
    const body = `${"word ".repeat(999)}end!!`;

    await postOnLesson(base.user.id, { body });

    const [email] = await resend.emails();
    expect(email.text).toContain(body);
    expect(email.html).toContain(body);
  });

  it("sends nothing when a comment is edited or deleted", async () => {
    const commentId = String(addComment());

    const edited = await postOnLesson(base.user.id, {
      intent: "edit-comment",
      commentId,
      body: "How, exactly?",
    });
    const deleted = await postOnLesson(base.user.id, {
      intent: "delete-comment",
      commentId,
    });

    expect(edited.actionData).toEqual({ ok: true });
    expect(deleted.actionData).toEqual({ ok: true });
    expect(await resend.emails()).toHaveLength(0);
  });

  it("sends nothing for a rejected comment", async () => {
    const outsider = addUser("Oli Outsider");
    const questionId = String(addComment());
    const replyId = String(addComment({ parentId: Number(questionId) }));

    const rejected = [
      await postOnLesson(base.user.id, { body: "   " }),
      await postOnLesson(base.user.id, { body: "x".repeat(5001) }),
      await postOnLesson(base.user.id, { parentId: replyId, body: "Deep" }),
      await replyOnQuestionsPage(base.instructor.id, {
        commentId: questionId,
        body: "   ",
      }),
    ];
    const forbidden = [
      await postOnLesson(outsider.id, { body: "Let me in" }),
      await replyOnQuestionsPage(outsider.id, {
        commentId: questionId,
        body: "Let me in",
      }),
    ];

    for (const { actionData } of rejected) {
      expect(actionData).toMatchObject({ ok: false });
    }
    expect(forbidden.map(({ status }) => status)).toEqual([403, 403]);
    expect(await resend.emails()).toHaveLength(0);
  });

  it.each(["question", "reply"])(
    "still saves the %s when the email can't be sent",
    async (kind) => {
      const logError = vi.spyOn(console, "error").mockReturnValue();
      vi.stubEnv("EMAIL_FROM", "");

      const response =
        kind === "question"
          ? await postOnLesson(base.user.id, { body: "How?" })
          : await replyOnQuestionsPage(base.instructor.id, {
              commentId: String(addComment()),
              body: "Like this",
            });
      await waitForNotifications();

      expect(response.actionData).toEqual({ ok: true });
      expect(logError).toHaveBeenCalledOnce();
      expect(logError.mock.calls[0][0]).toContain("event=comment");
    }
  );
});
