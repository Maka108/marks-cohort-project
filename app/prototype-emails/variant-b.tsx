// PROTOTYPE variant B, "One big button": branded, headline, one line, one button.
// Teases comments so people click through. Money details go in small print.
// The seeded course covers are SVG, which Gmail and Outlook do not show, so no image.
import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from "react-email";
import { question, refundReason, reply, urls, type EmailSet } from "./data";

const tease = (s: string) => (s.length > 70 ? `“${s.slice(0, 70).trimEnd()}…”` : `“${s}”`);

function Poster({ preview, title, line, cta, href, small }: {
  preview: string; title: string; line: string; cta: string; href: string; small?: string;
}) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: "#f5f5f5", fontFamily: "Inter, Helvetica, Arial, sans-serif", margin: 0, padding: "24px 12px" }}>
        <Container style={{ maxWidth: 520, margin: "0 auto", backgroundColor: "#fff", borderRadius: 10, overflow: "hidden" }}>
          <Section style={{ backgroundColor: "#171717", padding: "18px 32px" }}>
            <Text style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: 0 }}>Cadence</Text>
          </Section>
          <Section style={{ padding: "40px 32px 36px" }}>
            <Heading as="h1" style={{ fontSize: 28, lineHeight: "34px", color: "#171717", margin: "0 0 14px" }}>{title}</Heading>
            <Text style={{ fontSize: 16, lineHeight: "25px", color: "#404040", margin: "0 0 28px" }}>{line}</Text>
            <Button href={href} style={{ backgroundColor: "#171717", color: "#fff", borderRadius: 8, padding: "14px 26px", fontSize: 16, fontWeight: 600 }}>{cta}</Button>
            {small && <Text style={{ fontSize: 13, lineHeight: "20px", color: "#666", margin: "28px 0 0" }}>{small}</Text>}
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const make = (subject: string, props: Parameters<typeof Poster>[0]) => ({
  from: "Cadence", subject, preview: props.preview, body: <Poster {...props} />,
});

export const variantB: EmailSet = {
  purchase: make("Welcome to Introduction to TypeScript", {
    preview: "Your first lesson is ready.", title: "Introduction to TypeScript is yours",
    line: "Your first lesson is ready when you are.", cta: "Start learning", href: urls.course,
    small: "You paid $49.99 on 19 December 2026. You can make a Refund request up to 2 January 2027 if you're under halfway through.",
  }),
  team: make("Your Team licence is ready", {
    preview: "5 Seats to hand out.", title: "You have 5 Seats to hand out",
    line: "They're for Building REST APIs with Node.js. Send one code to each person on your team.",
    cta: "Get the codes", href: urls.team, small: "You paid $299.95 on 19 December 2026.",
  }),
  claim: make("Welcome to Building REST APIs with Node.js", {
    preview: "Your Seat is claimed.", title: "Your Seat is claimed",
    line: "Building REST APIs with Node.js is ready when you are. There's nothing to pay.", cta: "Start learning", href: urls.nodeCourse,
  }),
  "refund-learner": make("We have your Refund request", {
    preview: "An Admin will review it.", title: "We have your Refund request",
    line: "It's for $49.99 on Introduction to TypeScript. An Admin will review it, and you can keep using the course while it's Pending.",
    cta: "View your request", href: urls.settings,
  }),
  "refund-admin": make("New Refund request to review", {
    preview: "Emma Wilson, $49.99", title: "Emma Wilson wants $49.99 back",
    line: `For Introduction to TypeScript: ${tease(refundReason)}`, cta: "Review request", href: urls.adminRefunds,
  }),
  question: make("Emma Wilson asked a question", {
    preview: "On Introduction to TypeScript", title: "Emma Wilson asked a question", line: tease(question),
    cta: "Read and answer", href: urls.lesson, small: "Asked on “Your First TypeScript Program” in Introduction to TypeScript.",
  }),
  reply: make("Sarah Chen replied to your question", {
    preview: "On Introduction to TypeScript", title: "Sarah Chen replied to you", line: tease(reply),
    cta: "Read the reply", href: urls.lesson, small: "On “Your First TypeScript Program” in Introduction to TypeScript.",
  }),
};
