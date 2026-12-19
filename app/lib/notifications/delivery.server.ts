import type { ReactElement } from "react";
import { render } from "react-email";
import { Resend } from "resend";
import { readEmailSettings } from "./settings.server";

/** What happened, and the id of the saved record it happened to. */
export type NotificationSource = {
  event:
    | "purchase"
    | "team-licence"
    | "claim"
    | "refund-request-learner"
    | "refund-request-admin";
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
  compose: (linkTo: LinkTo) => NotificationEmail;
};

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
          await send(notification);
        } catch (error) {
          logFailure(source, error, notification.recipient.email);
        }
      })
    );
  } catch (error) {
    logFailure(source, error);
  }
}

async function send({ recipient, compose }: Notification) {
  const settings = readEmailSettings();
  const email = compose((path) => new URL(path, settings.appUrl).href);
  const subject = toSingleLine(email.subject);
  const html = await render(email.body);
  const text = await render(email.body, { plainText: true });

  if (!settings.sending) {
    console.log(
      `[notifications] EMAIL_SENDING is off, so this email was only logged.\n` +
        `To: ${recipient.email}\nSubject: ${subject}\n\n${text}`
    );
    return;
  }

  const senderName = toSenderName(email.senderName ?? "Cadence Notifications");
  const { error } = await new Resend(settings.apiKey).emails.send({
    from: `"${senderName}" <${settings.from}>`,
    to: recipient.email,
    replyTo: settings.replyTo,
    subject,
    html,
    text,
  });

  // The SDK returns most faults instead of throwing them.
  if (error) throw new Error(`Resend: ${error.name}: ${error.message}`);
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
      `recipient=${recipient}: ${withoutApiKey(reason)}`
  );
}

// A malformed key is quoted back in the fault that rejects it.
function withoutApiKey(message: string) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  return apiKey ? message.replaceAll(apiKey, "[RESEND_API_KEY]") : message;
}
