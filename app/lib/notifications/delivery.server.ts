import type { ReactElement } from "react";
import { render } from "react-email";
import { Resend, type CreateEmailOptions } from "resend";
import { z } from "zod";
import { oneClickMutePath, withoutMuteLinks } from "~/lib/mute-link.server";
import { readMutes, type MutableType } from "~/lib/mute.server";
import { readEmailSettings } from "./settings.server";

/** What happened, and the id of the saved record it happened to. */
export type NotificationSource = {
  event:
    | "purchase"
    | "team-licence"
    | "claim"
    | "refund-request-learner"
    | "refund-request-admin"
    | "comment";
  recordId: number;
};

export type NotificationEmail = {
  /** Defaults to "Cadence Notifications". */
  senderName?: string;
  subject: string;
  body: ReactElement;
};

/** Turns a path such as `/team` into a full address for an email. */
export type LinkTo = (path: string) => string;

export type Notification = {
  recipient: { id: number; email: string };
  /** Set when the recipient can Mute this email. Left out, it always goes. */
  mutableType?: MutableType;
  compose: (linkTo: LinkTo) => NotificationEmail;
};

const RETRY_PAUSE_MS = 1000;

// The SDK passes on whatever JSON came back with a failed response, so an
// error isn't sure to have the fields its types promise.
const UNNAMED = "unnamed_error";
const faultSchema = z
  .object({
    name: z.string().catch(UNNAMED),
    message: z.string().catch("No message"),
    statusCode: z.number().nullish().catch(null),
  })
  .catch({ name: UNNAMED, message: "No message" });

type Fault = z.infer<typeof faultSchema>;

/** The names a network fault or a 5xx can have when no status came with it. */
const BRIEF_WITHOUT_STATUS = new Set([
  "application_error", // The SDK got no usable answer.
  "internal_server_error",
  "TypeError", // `fetch` got no answer, and the SDK let it through.
  UNNAMED, // Not from Resend itself, but from a gateway in front of it.
]);

const inProgress = new Set<Promise<void>>();

/**
 * Runs `prepare` and sends the Notifications it returns, one email each,
 * without making the caller wait. No fault reaches the caller. Each one is
 * logged instead, and one recipient's fault doesn't stop the others.
 */
export function notifyInBackground(
  source: NotificationSource,
  prepare: () => Notification[]
) {
  const job = prepareAndSend(source, prepare).finally(() =>
    inProgress.delete(job)
  );
  inProgress.add(job);
}

/** Resolves once no send is in progress. For tests, in place of sleeps. */
export async function waitForNotifications() {
  while (inProgress.size > 0) {
    await Promise.all(inProgress);
  }
}

async function prepareAndSend(
  source: NotificationSource,
  prepare: () => Notification[]
) {
  // Let the response go out before doing any work.
  await new Promise((resolve) => setImmediate(resolve));

  try {
    const notifications = prepare();
    await Promise.all(
      notifications.map(async (notification) => {
        try {
          await send(source, notification);
        } catch (error) {
          logFailure(source, error, notification.recipient.email);
        }
      })
    );
  } catch (error) {
    logFailure(source, error);
  }
}

async function send(
  source: NotificationSource,
  { recipient, mutableType, compose }: Notification
) {
  const settings = readEmailSettings();
  const linkTo: LinkTo = (path) => new URL(path, settings.appUrl).href;
  const content = compose(linkTo);
  const subject = toSingleLine(content.subject);
  const html = await render(content.body);
  const text = await render(content.body, { plainText: true });

  // Last, so a person who Mutes while the email is being built is heard.
  if (mutableType && readMutes(recipient.id)[mutableType]) return;

  if (!settings.sending) {
    console.log(
      `[notifications] EMAIL_SENDING is off, so this email was only logged.\n` +
        `To: ${recipient.email}\nSubject: ${subject}\n\n${text}`
    );
    return;
  }

  const senderName = toSenderName(
    content.senderName ?? "Cadence Notifications"
  );
  const resend = new Resend(settings.apiKey);
  const email = {
    from: `"${senderName}" <${settings.from}>`,
    to: recipient.email,
    replyTo: settings.replyTo,
    subject,
    html,
    text,
    headers: mutableType && {
      "List-Unsubscribe": `<${linkTo(
        oneClickMutePath({ userId: recipient.id, type: mutableType })
      )}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
  // Resend drops a repeat of a key, so a retry can't arrive as a second copy.
  const idempotencyKey = `${source.event}/${source.recordId}/${recipient.id}`;
  const attempt = () => attemptSend(resend, email, idempotencyKey);

  let fault = await attempt();
  if (fault && isBrief(fault)) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS));
    fault = await attempt();
  }
  if (fault) throw new Error(`Resend: ${fault.name}: ${fault.message}`);
}

/** Returns what went wrong, or null once Resend has taken the email. */
async function attemptSend(
  resend: Resend,
  email: CreateEmailOptions,
  idempotencyKey: string
): Promise<Fault | null> {
  try {
    const { data, error } = await resend.emails.send(email, { idempotencyKey });
    return data ? null : faultSchema.parse(error);
  } catch (error) {
    return faultSchema.parse(error);
  }
}

/** Whether a fault is likely to be gone after a short pause. */
function isBrief({ name, statusCode }: Fault) {
  if (name === "rate_limit_exceeded") return true;
  if (statusCode) return statusCode >= 500;
  return BRIEF_WITHOUT_STATUS.has(name);
}

/** Line breaks and control characters would end an email header early. */
function toSingleLine(value: string) {
  return value.replace(/[\s\p{Cc}]+/gu, " ").trim();
}

/** Also drops what would close the quoted name or start an address. */
function toSenderName(value: string) {
  return toSingleLine(value.replace(/["\\<>]/g, ""));
}

function logFailure(
  { event, recordId }: NotificationSource,
  error: unknown,
  recipient = "unknown"
) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(
    `[notifications] Not sent. event=${event} record=${recordId} ` +
      `recipient=${recipient}: ${withoutSecrets(reason)}`
  );
}

// A malformed key is quoted back in the fault that rejects it, and a fault
// about the email itself may quote the Mute link in it.
function withoutSecrets(message: string) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  return withoutMuteLinks(
    apiKey ? message.replaceAll(apiKey, "[RESEND_API_KEY]") : message
  );
}
