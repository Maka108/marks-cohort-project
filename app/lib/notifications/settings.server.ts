import { z } from "zod";

const LOCAL_APP_URL = "http://localhost:5173";

// `NAME=` in an .env file gives an empty string. Read it as not set.
const blankAsMissing = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

function setting<T extends z.ZodType>(schema: T) {
  return z.preprocess(blankAsMissing, schema);
}

const sendingSchema = z.object({
  EMAIL_SENDING: setting(z.enum(["on", "off"]).default("off")),
});

const loggingSettingsSchema = z.object({
  APP_URL: setting(z.string().trim().url().default(LOCAL_APP_URL)),
});

const deliverySettingsSchema = z.object({
  RESEND_API_KEY: setting(z.string().trim()),
  EMAIL_FROM: setting(z.string().trim().email()),
  EMAIL_REPLY_TO: setting(z.string().trim().email()),
  APP_URL: setting(z.string().trim().url()),
});

function parseSettings<T extends z.ZodType>(schema: T): z.infer<T> {
  const result = schema.safeParse(process.env);
  if (result.success) return result.data;

  const problems = result.error.issues.map(
    (issue) => `${issue.path.join(".")} (${issue.message})`
  );
  throw new Error(`Email settings need fixing: ${problems.join(", ")}`);
}

/**
 * Reads the email settings from the environment. Read on each send, not at
 * startup, so a missing setting costs an email and never takes Cadence down.
 * The README lists every setting.
 */
export function readEmailSettings() {
  const { EMAIL_SENDING } = parseSettings(sendingSchema);

  if (EMAIL_SENDING === "off") {
    const { APP_URL } = parseSettings(loggingSettingsSchema);
    return { sending: false, appUrl: APP_URL } as const;
  }

  const settings = parseSettings(deliverySettingsSchema);
  return {
    sending: true,
    apiKey: settings.RESEND_API_KEY,
    from: settings.EMAIL_FROM,
    replyTo: settings.EMAIL_REPLY_TO,
    appUrl: settings.APP_URL,
  } as const;
}
