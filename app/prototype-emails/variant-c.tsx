// PROTOTYPE variant C, "Facts first": a receipt. Labelled rows carry the content,
// subjects start with the event so they can be filtered, and the link comes last.
import { Body, Column, Container, Head, Hr, Html, Link, Preview, Row, Section, Text } from "react-email";
import { question, refundReason, reply, urls, type EmailSet } from "./data";

function Slip({ preview, event, rows, total, cta, href, foot }: {
  preview: string; event: string; rows: [string, string][]; total?: [string, string];
  cta: string; href: string; foot?: string;
}) {
  const cell = { fontSize: 14, lineHeight: "21px", margin: 0 };
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: "#fff", fontFamily: "Helvetica, Arial, sans-serif", margin: 0, padding: 16 }}>
        <Container style={{ maxWidth: 560, margin: "0 auto", border: "1px solid #d4d4d4", padding: "22px 24px" }}>
          <Row>
            <Column><Text style={{ ...cell, fontSize: 17, fontWeight: 700, color: "#171717" }}>{event}</Text></Column>
            <Column align="right"><Text style={{ ...cell, color: "#666" }}>Cadence</Text></Column>
          </Row>
          <Hr style={{ borderColor: "#171717", margin: "14px 0 6px" }} />
          <Section>
            {rows.map(([k, v]) => (
              <Row key={k}>
                <Column style={{ width: 110, verticalAlign: "top", padding: "7px 12px 7px 0" }}><Text style={{ ...cell, color: "#666" }}>{k}</Text></Column>
                <Column style={{ verticalAlign: "top", padding: "7px 0" }}><Text style={{ ...cell, color: "#171717" }}>{v}</Text></Column>
              </Row>
            ))}
          </Section>
          {total && (
            <>
              <Hr style={{ borderColor: "#d4d4d4", margin: "6px 0" }} />
              <Row>
                <Column><Text style={{ ...cell, fontWeight: 700 }}>{total[0]}</Text></Column>
                <Column align="right"><Text style={{ ...cell, fontSize: 18, fontWeight: 700 }}>{total[1]}</Text></Column>
              </Row>
            </>
          )}
          <Hr style={{ borderColor: "#d4d4d4", margin: "8px 0 14px" }} />
          <Link href={href} style={{ fontSize: 14, fontWeight: 700, color: "#171717", textDecoration: "underline" }}>{cta}</Link>
          {foot && <Text style={{ ...cell, fontSize: 13, color: "#666", marginTop: 12 }}>{foot}</Text>}
        </Container>
      </Body>
    </Html>
  );
}

const make = (subject: string, props: Parameters<typeof Slip>[0]) => ({
  from: "Cadence Notifications", subject, preview: props.preview, body: <Slip {...props} />,
});
const TS = "Introduction to TypeScript";
const NODE = "Building REST APIs with Node.js";

export const variantC: EmailSet = {
  purchase: make(`Purchase: ${TS}, $49.99`, {
    preview: "Receipt and course link", event: "Purchase",
    rows: [["Course", TS], ["Instructor", "Sarah Chen"], ["Date", "19 December 2026"], ["Refund window", "Open until 2 January 2027"]],
    total: ["Paid", "$49.99"], cta: "Open the course", href: urls.course,
    foot: "To make a Refund request you must also be under halfway through the lessons and under two hours watched.",
  }),
  team: make(`Team licence: ${NODE}, 5 Seats, $299.95`, {
    preview: "Receipt and Seat codes", event: "Team licence purchase",
    rows: [["Course", NODE], ["Seats", "5, at $59.99 each"], ["Date", "19 December 2026"]],
    total: ["Paid", "$299.95"], cta: "Open your team page for the Seat codes", href: urls.team,
  }),
  claim: make(`Seat claimed: ${NODE}`, {
    preview: "Your Enrollment has started", event: "Seat claimed",
    rows: [["Course", NODE], ["Instructor", "Marcus Johnson"], ["Claimed", "19 December 2026"], ["Cost to you", "None. Your team paid."]],
    cta: "Open the course", href: urls.nodeCourse,
  }),
  "refund-learner": make(`Refund request, Pending: ${TS}`, {
    preview: "Waiting for an Admin's decision", event: "Refund request",
    rows: [["Status", "Pending, waiting for an Admin's decision"], ["Course", TS], ["Purchased", "14 December 2026"], ["Your access", "Unchanged while Pending"]],
    total: ["Refund amount", "$49.99"], cta: "View it in your settings", href: urls.settings,
  }),
  "refund-admin": make(`Refund request, Pending: Emma Wilson, $49.99`, {
    preview: TS, event: "Refund request to decide",
    rows: [["Learner", "Emma Wilson, emma@example.com"], ["Course", TS], ["Purchased", "14 December 2026 (5 days ago)"], ["Reason", refundReason]],
    total: ["Refund amount", "$49.99"], cta: "Approve or decline", href: urls.adminRefunds,
  }),
  question: make(`New question: ${TS}, Your First TypeScript Program`, {
    preview: question, event: "New question",
    rows: [["From", "Emma Wilson"], ["Course", TS], ["Lesson", "Your First TypeScript Program"], ["Question", question]],
    cta: "Answer on the lesson page", href: urls.lesson,
  }),
  reply: make(`Reply: ${TS}, Your First TypeScript Program`, {
    preview: reply, event: "Reply to your question",
    rows: [["From", "Sarah Chen, Instructor"], ["Lesson", "Your First TypeScript Program"], ["You asked", question], ["Reply", reply]],
    cta: "Open the lesson", href: urls.lesson,
  }),
};
