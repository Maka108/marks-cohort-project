import { eq } from "drizzle-orm";
import { db } from "~/db";
import { users } from "~/db/schema";

/** The Notifications a person can Mute. Every other one is always sent. */
export const MUTABLE_TYPES = ["newQuestion", "reply"] as const;

export type MutableType = (typeof MUTABLE_TYPES)[number];

/** Which Notifications a person has Muted. */
export function readMutes(userId: number): Record<MutableType, boolean> {
  const mutes = db
    .select({ newQuestion: users.newQuestionMuted, reply: users.replyMuted })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  if (!mutes) throw new Error("User not found");

  return mutes;
}

/** Mutes one type of Notification, or turns it back on. Safe to repeat. */
export function setMute(userId: number, type: MutableType, muted: boolean) {
  db.update(users)
    .set(type === "reply" ? { replyMuted: muted } : { newQuestionMuted: muted })
    .where(eq(users.id, userId))
    .run();
}
