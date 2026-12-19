import { eq } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { db } from "~/db";
import {
  comments,
  courses,
  lessons,
  modules,
  users,
  UserRole,
} from "~/db/schema";
import { mutePath } from "~/lib/mute-link.server";
import type { MutableType } from "~/lib/mute.server";
import { notifyInBackground, type Notification } from "./delivery.server";
import { Note } from "./note";

type CommentFacts = NonNullable<ReturnType<typeof getCommentFacts>>;
type Recipient = { id: number; name: string; email: string };

function getCommentFacts(commentId: number) {
  const authors = alias(users, "authors");
  const instructors = alias(users, "instructors");
  const questions = alias(comments, "questions");
  const askers = alias(users, "askers");

  return db
    .select({
      id: comments.id,
      body: comments.body,
      author: { id: authors.id, name: authors.name, role: authors.role },
      instructor: {
        id: instructors.id,
        name: instructors.name,
        email: instructors.email,
      },
      /** Whoever wrote the question this replies to. Null for a question. */
      asker: { id: askers.id, name: askers.name, email: askers.email },
      lessonId: lessons.id,
      lessonTitle: lessons.title,
      courseTitle: courses.title,
      courseSlug: courses.slug,
    })
    .from(comments)
    .innerJoin(authors, eq(comments.userId, authors.id))
    .innerJoin(lessons, eq(comments.lessonId, lessons.id))
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .innerJoin(instructors, eq(courses.instructorId, instructors.id))
    .leftJoin(questions, eq(comments.parentId, questions.id))
    .leftJoin(askers, eq(questions.userId, askers.id))
    .where(eq(comments.id, commentId))
    .get();
}

/**
 * Someone saved a comment. A comment with no parent is a question, and goes to
 * the course's Instructor. One with a parent is a reply, and goes to whoever
 * asked the question. Nobody else in the thread is emailed.
 */
export function notifyComment({ commentId }: { commentId: number }) {
  notifyInBackground({ event: "comment", recordId: commentId }, () => {
    const comment = getCommentFacts(commentId);
    if (!comment) throw new Error("Comment not found");

    return comment.asker
      ? replyNotifications(comment, comment.asker)
      : questionNotifications(comment);
  });
}

function questionNotifications(comment: CommentFacts): Notification[] {
  const { author, instructor, lessonTitle, courseTitle } = comment;
  const byStaff = author.role === UserRole.Admin || author.id === instructor.id;
  if (byStaff) return [];

  return [
    commentNotification(comment, instructor, {
      mutableType: "newQuestion",
      subject: `Question on "${lessonTitle}"`,
      intro: `${author.name} asked this on "${lessonTitle}" in ${courseTitle}:`,
      linkText: "Answer on the lesson page",
      muteText: "Mute new question emails",
    }),
  ];
}

function replyNotifications(
  comment: CommentFacts,
  asker: Recipient
): Notification[] {
  const { author, lessonTitle } = comment;
  if (author.id === asker.id) return [];

  return [
    commentNotification(comment, asker, {
      mutableType: "reply",
      subject: `Re: your question on "${lessonTitle}"`,
      intro: `${author.name} replied to your question on "${lessonTitle}":`,
      linkText: "See it on the lesson page",
      muteText: "Mute reply emails",
    }),
  ];
}

/** What both emails share: they come from the author and quote the comment. */
function commentNotification(
  { id, body, author, courseSlug, lessonId }: CommentFacts,
  recipient: Recipient,
  wording: {
    mutableType: MutableType;
    subject: string;
    intro: string;
    linkText: string;
    muteText: string;
  }
): Notification {
  return {
    recipient,
    mutableType: wording.mutableType,
    compose: (linkTo) => ({
      senderName: `${author.name} via Cadence`,
      subject: wording.subject,
      body: (
        <Note
          preview={body}
          recipientName={recipient.name}
          intro={wording.intro}
          quote={body}
          link={{
            text: wording.linkText,
            href: linkTo(
              `/courses/${courseSlug}/lessons/${lessonId}?comment=${id}`
            ),
          }}
          footer={`Replying to this email won't reach ${author.name}.`}
          muteLink={{
            text: wording.muteText,
            href: linkTo(
              mutePath({ userId: recipient.id, type: wording.mutableType })
            ),
          }}
        />
      ),
    }),
  };
}
