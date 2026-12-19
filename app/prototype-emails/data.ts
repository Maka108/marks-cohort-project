// PROTOTYPE. Throwaway: fake data shared by the three email variants.
import type { ReactElement } from "react";

const SITE = "https://cadence.example";

export const urls = {
  course: `${SITE}/courses/introduction-to-typescript`,
  nodeCourse: `${SITE}/courses/building-rest-apis-with-nodejs`,
  team: `${SITE}/team`,
  settings: `${SITE}/settings`,
  // No such page exists in the app yet.
  adminRefunds: `${SITE}/admin/refunds`,
  lesson: `${SITE}/courses/introduction-to-typescript/lessons/3`,
};

export const question =
  "I'm getting “tsc: command not found” when I run the compile step. Did I miss an install somewhere?";
export const reply =
  "That usually means TypeScript is installed locally but not on your PATH. Run “npx tsc --version”, or install it globally with “npm i -g typescript”. I'd stick with npx: it keeps the version pinned to the project.";
export const refundReason =
  "I bought this thinking it covered React with TypeScript. It is a good course but not what I need right now.";

export type EventKey =
  | "purchase"
  | "team"
  | "claim"
  | "refund-learner"
  | "refund-admin"
  | "question"
  | "reply";

export const events: { key: EventKey; name: string; to: string; note?: string }[] = [
  { key: "purchase", name: "Purchase", to: "Emma Wilson (Learner)" },
  { key: "team", name: "Team licence purchase", to: "Olivia Martinez (buyer)" },
  { key: "claim", name: "Claim", to: "Liam Thompson (Learner)" },
  {
    key: "refund-learner",
    name: "Refund request made",
    to: "Emma Wilson (Learner)",
    note: "Does not promise a decision email: Approved and Declined Notifications are not in the first release.",
  },
  {
    key: "refund-admin",
    name: "Refund request made",
    to: "Alex Rivera (Admin)",
    note: "The link has nowhere to go: the app has no page where an Admin sees Refund requests.",
  },
  {
    key: "question",
    name: "New question",
    to: "Sarah Chen (Instructor)",
    note: "Links to the lesson. Comments have no anchors yet, so it cannot jump to the exact question.",
  },
  { key: "reply", name: "Reply to a question", to: "Emma Wilson (Learner)" },
];

export type Email = {
  from: string;
  subject: string;
  preview: string;
  body: ReactElement;
};
export type EmailSet = Record<EventKey, Email>;
