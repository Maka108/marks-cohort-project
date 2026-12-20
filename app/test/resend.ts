import { vi } from "vitest";
import { z } from "zod";
import { waitForNotifications } from "~/lib/notifications.server";

const sentEmailSchema = z.object({
  from: z.string(),
  to: z.string(),
  reply_to: z.string(),
  subject: z.string(),
  html: z.string(),
  text: z.string(),
  headers: z.record(z.string()).optional(),
});

/** One request to Resend: the email, and the HTTP headers it was sent with. */
export type SentEmail = z.infer<typeof sentEmailSchema> & {
  requestHeaders: Headers;
};

export const TEST_SETTINGS = {
  EMAIL_SENDING: "on",
  RESEND_API_KEY: "re_test_key",
  EMAIL_FROM: "hello@notifications.cadence.test",
  EMAIL_REPLY_TO: "support@cadence.test",
  APP_URL: "https://cadence.test",
  MUTE_SECRET: "a-test-secret-of-thirty-two-chars",
};

/**
 * Turns real sending on with test settings and replaces the network, so no
 * test can reach Resend. Undo it in `afterEach` with `vi.unstubAllGlobals()`
 * and `vi.unstubAllEnvs()`.
 *
 * Every request succeeds unless `respond` is given a replacement with
 * `mockImplementation` or `mockResolvedValueOnce`.
 */
export function fakeResend() {
  for (const [name, value] of Object.entries(TEST_SETTINGS)) {
    vi.stubEnv(name, value);
  }

  const sent: SentEmail[] = [];
  const respond = vi.fn(async (): Promise<Response> =>
    Response.json({ id: "email_1" })
  );

  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (request.url !== "https://api.resend.com/emails") {
      throw new Error(`Unexpected request to ${request.url}`);
    }
    sent.push({
      ...sentEmailSchema.parse(await request.json()),
      requestHeaders: request.headers,
    });
    return respond();
  });
  vi.stubGlobal("fetch", fetch);

  return {
    fetch,
    respond,
    /** Every email sent so far, once the sends in progress have finished. */
    async emails() {
      await waitForNotifications();
      return sent;
    },
  };
}
