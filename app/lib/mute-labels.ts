import type { MutableType } from "./mute.server";

/** How each Notification a person can Mute is named on screen. */
export const MUTE_LABELS: Record<
  MutableType,
  { title: string; detail: string }
> = {
  newQuestion: {
    title: "New questions",
    detail: "When someone asks a question on one of your courses.",
  },
  reply: {
    title: "Replies",
    detail: "When someone replies to a question you asked.",
  },
};
