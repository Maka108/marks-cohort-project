import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "~/db";
import { users } from "~/db/schema";

/** The Notifications a person can Mute. Every other one is always sent. */
export const MUTABLE_TYPES = ["newQuestion", "reply"] as const;

export type MutableType = (typeof MUTABLE_TYPES)[number];

/** Where each person's choice is stored. */
const MUTE_COLUMNS = {
  newQuestion: "newQuestionMuted",
  reply: "replyMuted",
} as const satisfies Record<
  MutableType,
  `${string}Muted` & keyof typeof users.$inferInsert
>;

/** The form field that says whether to Mute or to turn back on. */
export const mutedField = z
  .enum(["true", "false"])
  .transform((value) => value === "true");

/** Which Notifications a person has Muted. */
export function readMutes(userId: number): Record<MutableType, boolean> {
  const mutes = db
    .select({
      newQuestion: users[MUTE_COLUMNS.newQuestion],
      reply: users[MUTE_COLUMNS.reply],
    })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  if (!mutes) throw new Error("User not found");

  return mutes;
}

/** Mutes one type of Notification, or turns it back on. Safe to repeat. */
export function setMute(userId: number, type: MutableType, muted: boolean) {
  db.update(users)
    .set({ [MUTE_COLUMNS[type]]: muted })
    .where(eq(users.id, userId))
    .run();
}
