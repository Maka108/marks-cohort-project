import { createHmac, timingSafeEqual } from "node:crypto";
import { data } from "react-router";
import { z } from "zod";
import { MUTABLE_TYPES, type MutableType } from "./mute.server";
import { readMuteSecret } from "./notifications/settings.server";

/** What one Mute link covers: one person and one type of Notification. */
export type MuteTarget = { userId: number; type: MutableType };

// The token goes in the query string, never in the path, because React Router
// puts the path in some of the errors it logs.
const tokenSchema = z
  .string()
  .regex(/^[A-Za-z]+\.[1-9]\d*\.[\w-]+$/)
  .transform((token) => token.split("."))
  .pipe(
    z.tuple([z.enum(MUTABLE_TYPES), z.coerce.number().int().safe(), z.string()])
  );

/** The page that asks before it Mutes. This is the link people see. */
export function mutePath(target: MuteTarget) {
  return `/mute?${muteQuery(target)}`;
}

/** The address a mail app's own unsubscribe button posts to. */
export function oneClickMutePath(target: MuteTarget) {
  return `/mute/one-click?${muteQuery(target)}`;
}

/** Reads who and what a Mute link covers. Throws a 403 if it isn't ours. */
export function readMuteLink(searchParams: URLSearchParams): MuteTarget {
  const token = tokenSchema.safeParse(searchParams.get("token"));
  if (token.success) {
    const [type, userId, signature] = token.data;
    if (isSameText(signature, sign({ userId, type }))) return { userId, type };
  }

  throw data("This Mute link isn't valid. Open it from the email again.", {
    status: 403,
  });
}

/** Takes any Mute link out of a message, so that it is safe to log. */
export function withoutMuteLinks(message: string) {
  const token = `(?:${MUTABLE_TYPES.join("|")})\\.\\d+\\.[\\w-]*`;
  return message.replace(
    new RegExp(`(?:https?://[^\\s"'<>]*)?${token}`, "g"),
    "[Mute link]"
  );
}

function muteQuery({ userId, type }: MuteTarget) {
  const token = `${type}.${userId}.${sign({ userId, type })}`;
  return new URLSearchParams({ token }).toString();
}

function sign({ userId, type }: MuteTarget) {
  return createHmac("sha256", readMuteSecret())
    .update(`mute:${type}:${userId}`)
    .digest("base64url");
}

/** Takes the same time wherever the texts differ, so nothing can be guessed. */
function isSameText(a: string, b: string) {
  const [first, second] = [Buffer.from(a), Buffer.from(b)];
  return first.length === second.length && timingSafeEqual(first, second);
}
