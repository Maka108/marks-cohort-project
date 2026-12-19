import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/db", () => import("~/test/db"));

import {
  coupons,
  courses,
  enrollments,
  lessons,
  modules,
  UserRole,
  users,
} from "~/db/schema";
import { waitForNotifications } from "~/lib/notifications.server";
import { callResource, visit } from "~/test/browser";
import { db, resetTestDb } from "~/test/db";
import { fakeResend, TEST_SETTINGS } from "~/test/resend";
import { seedBaseData } from "~/test/setup";
import * as lessonRoute from "./courses.$slug.lessons.$lessonId";
import * as muteRoute from "./mute";
import * as oneClickRoute from "./mute.one-click";
import * as purchaseRoute from "./courses.$slug.purchase";
import * as refundRoute from "./courses.$slug.refund";
import * as redeemRoute from "./redeem.$code";
import * as settingsRoute from "./settings";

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
  db.insert(enrollments)
    .values({ userId: base.user.id, courseId: base.course.id })
    .run();
  resend = fakeResend();
});

afterEach(async () => {
  await waitForNotifications();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function postComment(userId: number, form: Record<string, string>) {
  return visit("/courses/:slug/lessons/:lessonId", lessonRoute, {
    url: `/courses/test-course/lessons/${lessonId}`,
    form: { intent: "create-comment", ...form },
    userId,
  });
}

/** The Learner asks, and the Instructor replies. Returns both emails. */
async function sendBothEmails() {
  await postComment(base.user.id, { body: "How?" });
  await postComment(base.instructor.id, { parentId: "1", body: "Like so" });
  const emails = await resend.emails();
  const question = emails.find(({ to }) => to === "instructor@example.com");
  const reply = emails.find(({ to }) => to === "test@example.com");
  if (!question || !reply) throw new Error("An email is missing");
  return { question, reply };
}

/** The link a reader would press at the end of the email. */
function muteLinkIn(email: { html: string }) {
  const href = email.html.match(/<a href="([^"]*)"[^>]*>Mute [^<]*<\/a>/)?.[1];
  if (!href) throw new Error("The email has no Mute link");
  return href.replaceAll("&amp;", "&");
}

function openMutePage(url: string, userId?: number) {
  return visit("/mute", muteRoute, { url, userId });
}

function pressMute(url: string, muted = "true", userId?: number) {
  return visit("/mute", muteRoute, { url, form: { muted }, userId });
}

/** The address the reader's mail app uses for its unsubscribe button. */
function unsubscribeAddressIn(email: { headers?: Record<string, string> }) {
  const address = email.headers?.["List-Unsubscribe"]?.match(/^<(.*)>$/)?.[1];
  if (!address) throw new Error("The email has no List-Unsubscribe address");
  return address;
}

function callOneClick(url: string, form?: Record<string, string>) {
  return callResource("/mute/one-click", oneClickRoute, { url, form });
}

const ONE_CLICK = { "List-Unsubscribe": "One-Click" };

/** What the person's own settings page says is Muted. */
async function mutesOf(userId: number) {
  const { loaderData } = await visit("/settings", settingsRoute, {
    url: "/settings",
    userId,
  });
  return loaderData.mutes
    .filter(({ muted }: { muted: boolean }) => muted)
    .map(({ type }: { type: string }) => type);
}

describe("Mute link", () => {
  it.each([
    ["question", "newQuestion", "Test Instructor"],
    ["reply", "reply", "Test User"],
  ] as const)(
    "at the end of a %s email Mutes only once the button is pressed, and can be undone",
    async (kind, type, name) => {
      const email = (await sendBothEmails())[kind];
      const person = kind === "question" ? base.instructor : base.user;
      const link = muteLinkIn(email);
      expect(link).toMatch(/^https:\/\/cadence\.test\/mute\?/);
      expect(email.text.trim().endsWith(link)).toBe(true);

      const opened = await openMutePage(link);
      expect(opened.status).toBe(200);
      expect(opened.loaderData).toEqual({ name, type, muted: false });
      expect(await mutesOf(person.id)).toEqual([]);

      const pressed = await pressMute(link);
      expect(pressed.status).toBe(200);
      expect(pressed.loaderData).toEqual({ name, type, muted: true });
      expect(await mutesOf(person.id)).toEqual([type]);

      await pressMute(link);
      expect(await mutesOf(person.id)).toEqual([type]);

      const undone = await pressMute(link, "false");
      expect(undone.loaderData).toEqual({ name, type, muted: false });
      expect(await mutesOf(person.id)).toEqual([]);
    }
  );

  it("affects the person in the link, whoever is signed in", async () => {
    const link = muteLinkIn((await sendBothEmails()).reply);

    const opened = await openMutePage(link, base.instructor.id);
    await pressMute(link, "true", base.instructor.id);

    expect(opened.loaderData).toMatchObject({ name: "Test User" });
    expect(await mutesOf(base.user.id)).toEqual(["reply"]);
    expect(await mutesOf(base.instructor.id)).toEqual([]);
  });

  it("still works in an old email", async () => {
    const link = muteLinkIn((await sendBothEmails()).reply);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2099-01-01") });

    await pressMute(link);

    expect(await mutesOf(base.user.id)).toEqual(["reply"]);
    vi.useRealTimers();
  });

  it("refuses a form with anything but on or off", async () => {
    const link = muteLinkIn((await sendBothEmails()).reply);

    expect((await pressMute(link, "maybe")).status).toBe(400);
    expect(await mutesOf(base.user.id)).toEqual([]);
  });
});

describe("List-Unsubscribe", () => {
  it.each([
    ["question", "newQuestion"],
    ["reply", "reply"],
  ] as const)(
    "on a %s email Mutes with an empty 200, and does no harm twice",
    async (kind, type) => {
      const email = (await sendBothEmails())[kind];
      const person = kind === "question" ? base.instructor : base.user;
      const address = unsubscribeAddressIn(email);
      expect(address).toMatch(/^https:\/\/cadence\.test\/mute\/one-click\?/);
      expect(email.headers?.["List-Unsubscribe-Post"]).toBe(
        "List-Unsubscribe=One-Click"
      );

      for (const _time of ["first", "second"]) {
        const response = await callOneClick(address, ONE_CLICK);
        expect(response.status).toBe(200);
        expect(await response.text()).toBe("");
        expect(await mutesOf(person.id)).toEqual([type]);
      }
    }
  );

  it("sends a GET to the Mute page and changes nothing", async () => {
    const { reply } = await sendBothEmails();

    const response = await callOneClick(unsubscribeAddressIn(reply));

    expect(response.status).toBe(302);
    const page = new URL(
      response.headers.get("Location") ?? "",
      "https://cadence.test"
    );
    expect(page.href).toBe(muteLinkIn(reply));
    expect(await mutesOf(base.user.id)).toEqual([]);
  });
});

describe("A changed or invalid link", () => {
  const changes: [string, (token: string) => string][] = [
    ["another person", (token) => token.replace(".1.", ".2.")],
    ["another type", (token) => token.replace("reply", "newQuestion")],
    ["an unknown type", (token) => token.replace("reply", "purchase")],
    [
      "another signature of the same length",
      (token) => token.replace(/.$/, (last) => (last === "A" ? "E" : "A")),
    ],
    ["a shortened signature", (token) => token.slice(0, -1)],
    ["no signature", (token) => token.replace(/[^.]*$/, "")],
    ["a longer signature", (token) => `${token}A`],
    ["no token", () => ""],
  ];

  it.each(changes)(
    "is refused and changes nothing: %s",
    async (_name, change) => {
      const { reply } = await sendBothEmails();
      const changed = (address: string) => {
        const url = new URL(address);
        const token = url.searchParams.get("token") ?? "";
        expect(change(token)).not.toBe(token);
        url.searchParams.set("token", change(token));
        return url.href;
      };
      const page = changed(muteLinkIn(reply));

      expect((await openMutePage(page)).status).toBe(403);
      expect((await pressMute(page)).status).toBe(403);
      const oneClick = changed(unsubscribeAddressIn(reply));
      expect((await callOneClick(oneClick, ONE_CLICK)).status).toBe(403);

      expect(await mutesOf(base.user.id)).toEqual([]);
      expect(await mutesOf(base.instructor.id)).toEqual([]);
    }
  );

  it("is refused when it was signed with another secret", async () => {
    const { reply } = await sendBothEmails();
    vi.stubEnv("MUTE_SECRET", "another-secret-of-thirty-two-chars");

    expect((await pressMute(muteLinkIn(reply))).status).toBe(403);
    expect(await mutesOf(base.user.id)).toEqual([]);
  });
});

describe("Emails about money and access", () => {
  it("carry no Mute link and no List-Unsubscribe headers", async () => {
    db.insert(users)
      .values({ name: "Ada", email: "ada@example.com", role: UserRole.Admin })
      .run();
    const claimer = db
      .insert(users)
      .values({ name: "Cy", email: "cy@example.com", role: UserRole.Student })
      .returning()
      .get();
    db.update(courses).set({ price: 4999 }).run();
    const purchase = (form: Record<string, string>) =>
      visit("/courses/:slug/purchase", purchaseRoute, {
        url: "/courses/test-course/purchase",
        form,
        userId: base.instructor.id,
      });
    // A missing Mute secret can't stop these five either.
    vi.stubEnv("MUTE_SECRET", "");

    await purchase({ intent: "confirm-purchase" });
    await visit("/courses/:slug/refund", refundRoute, {
      url: "/courses/test-course/refund",
      form: { reason: "It covers React less than I hoped." },
      userId: base.instructor.id,
    });
    await purchase({ intent: "confirm-team-purchase", quantity: "1" });
    const [seat] = db.select().from(coupons).all();
    await visit("/redeem/:code", redeemRoute, {
      url: `/redeem/${seat.code}`,
      form: { intent: "confirm-redeem" },
      userId: claimer.id,
    });

    const emails = await resend.emails();
    expect(emails).toHaveLength(5);
    for (const email of emails) {
      expect(Object.keys(email.headers ?? {})).toEqual([]);
      expect(email.html + email.text).not.toMatch(/mute/i);
    }
  });
});

describe("The Mute secret", () => {
  it("isn't needed while emails are only logged", async () => {
    const log = vi.spyOn(console, "log").mockReturnValue();
    for (const name of Object.keys(TEST_SETTINGS)) vi.stubEnv(name, "");

    await postComment(base.user.id, { body: "How?" });
    await waitForNotifications();

    expect(resend.fetch).not.toHaveBeenCalled();
    const [link] =
      log.mock.calls[0][0].match(/http:\/\/localhost:5173\/mute\?\S+/) ?? [];
    await pressMute(link);
    expect(await mutesOf(base.instructor.id)).toEqual(["newQuestion"]);
  });

  it.each(["", "too-short"])(
    "set to '%s' costs the email, not the comment, once sending is on",
    async (secret) => {
      const logError = vi.spyOn(console, "error").mockReturnValue();
      vi.stubEnv("MUTE_SECRET", secret);

      const response = await postComment(base.user.id, { body: "How?" });

      expect(response.actionData).toEqual({ ok: true });
      expect(await resend.emails()).toHaveLength(0);
      expect(logError).toHaveBeenCalledOnce();
      expect(logError.mock.calls[0][0]).toContain("MUTE_SECRET");
      expect(logError.mock.calls[0][0]).not.toContain("too-short");
    }
  );
});

describe("Error logs", () => {
  it("never carry a Mute link that Resend quotes back", async () => {
    const logError = vi.spyOn(console, "error").mockReturnValue();
    // This list grows with each request, before its answer is written.
    const sent = await resend.emails();
    resend.respond.mockImplementation(async () => {
      const [email] = sent;
      return Response.json(
        {
          statusCode: 422,
          name: "validation_error",
          message: `Invalid email: ${JSON.stringify(email)} ${email.html}`,
        },
        { status: 422 }
      );
    });

    await postComment(base.user.id, { body: "How?" });
    await waitForNotifications();

    expect(sent).toHaveLength(1);
    const links = [muteLinkIn(sent[0]), unsubscribeAddressIn(sent[0])];
    const [message] = logError.mock.calls[0];
    expect(message).toContain("validation_error");
    for (const link of links) {
      const token = new URL(link).searchParams.get("token") ?? "";
      expect(message).not.toContain(token.split(".")[2]);
    }
    expect(message).not.toMatch(/\/mute/);
  });
});
