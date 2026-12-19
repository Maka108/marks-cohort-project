// PROTOTYPE variant A, "Plain note": reads like a person typed it.
// No logo, no button, no box. The link sits inside the sentence. Full comment text.
import { Body, Container, Head, Html, Link, Preview, Text } from "react-email";
import type { ReactNode } from "react";
import { question, refundReason, reply, urls, type EmailSet } from "./data";

const p = { fontSize: 15, lineHeight: "24px", color: "#222", margin: "0 0 16px" };
const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} style={{ color: "#1a56db", textDecoration: "underline" }}>
    {children}
  </Link>
);
const Quote = ({ children }: { children: ReactNode }) => (
  <Text style={{ ...p, borderLeft: "3px solid #ccc", paddingLeft: 14, color: "#444" }}>
    {children}
  </Text>
);

function Note({ preview, name, sign = "Cadence", children }: {
  preview: string; name: string; sign?: string; children: ReactNode;
}) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: "#fff", fontFamily: "Arial, sans-serif", margin: 0 }}>
        <Container style={{ maxWidth: 560, margin: 0, padding: 24 }}>
          <Text style={p}>Hi {name},</Text>
          {children}
          <Text style={{ ...p, margin: 0 }}>{sign}</Text>
        </Container>
      </Body>
    </Html>
  );
}

const make = (from: string, subject: string, preview: string, name: string, children: ReactNode) => ({
  from, subject, preview,
  body: <Note preview={preview} name={name}>{children}</Note>,
});

export const variantA: EmailSet = {
  purchase: make("Cadence", "You're in: Introduction to TypeScript", "Start whenever you like.", "Emma", <>
    <Text style={p}>Thanks for buying Introduction to TypeScript. You can <A href={urls.course}>start the first lesson</A> whenever you like.</Text>
    <Text style={p}>You paid $49.99 on 19 December 2026. If it isn't for you, you can make a Refund request up to 2 January 2027, as long as you're under halfway through.</Text>
  </>),
  team: make("Cadence", "Your 5 Seats for Building REST APIs with Node.js", "Share one code with each person.", "Olivia", <>
    <Text style={p}>Your Team licence is ready: 5 Seats on Building REST APIs with Node.js. Each Seat has its own code. <A href={urls.team}>Get the codes from your team page</A> and send one to each person.</Text>
    <Text style={p}>You paid $299.95 on 19 December 2026.</Text>
  </>),
  claim: make("Cadence", "You're in: Building REST APIs with Node.js", "Your Seat is claimed.", "Liam", <>
    <Text style={p}>You've claimed your Seat on Building REST APIs with Node.js. There's nothing to pay. You can <A href={urls.nodeCourse}>start the first lesson</A> whenever you like.</Text>
  </>),
  "refund-learner": make("Cadence", "We have your Refund request", "An Admin will look at it. Nothing else to do.", "Emma", <>
    <Text style={p}>We have your Refund request for Introduction to TypeScript. The Refund amount is $49.99, the full amount you paid.</Text>
    <Text style={p}>An Admin reviews every request by hand, so there's nothing else for you to do. You can keep using the course while it's Pending, and <A href={urls.settings}>see the request in your settings</A>.</Text>
  </>),
  "refund-admin": make("Cadence", "Emma Wilson made a Refund request", "$49.99, Introduction to TypeScript", "Alex", <>
    <Text style={p}>Emma Wilson made a Refund request for $49.99 on Introduction to TypeScript, bought 5 days ago. They wrote:</Text>
    <Quote>{refundReason}</Quote>
    <Text style={p}><A href={urls.adminRefunds}>Approve or decline it</A>.</Text>
  </>),
  question: make("Emma Wilson via Cadence", "Question on “Your First TypeScript Program”", question, "Sarah", <>
    <Text style={p}>Emma Wilson asked this on “Your First TypeScript Program” in Introduction to TypeScript:</Text>
    <Quote>{question}</Quote>
    <Text style={p}><A href={urls.lesson}>Answer on the lesson page</A>. Replying to this email won't reach Emma.</Text>
  </>),
  reply: make("Sarah Chen via Cadence", "Re: your question on “Your First TypeScript Program”", reply, "Emma", <>
    <Text style={p}>Sarah Chen replied to your question on “Your First TypeScript Program”:</Text>
    <Quote>{reply}</Quote>
    <Text style={p}><A href={urls.lesson}>See it on the lesson page</A>. Replying to this email won't reach Sarah.</Text>
  </>),
};
