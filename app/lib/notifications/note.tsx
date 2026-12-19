import { Fragment } from "react";
import {
  Body,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "react-email";

type NoteProps = {
  /** The line an inbox shows after the subject. */
  preview: string;
  recipientName: string;
  /** Says who wrote the quote, and where. */
  intro: string;
  /** What the person wrote. Shown in full, with its line breaks. */
  quote: string;
  link: { text: string; href: string };
  /** Small print that ends the note, one line each. */
  footer: string[];
};

const text = {
  fontSize: 15,
  lineHeight: "24px",
  color: "#222",
  margin: "0 0 16px",
};

/**
 * The email design for a conversation: a short note from a person, with no
 * logo, box or button. Values are plain text. React escapes them.
 */
export function Note({
  preview,
  recipientName,
  intro,
  quote,
  link,
  footer,
}: NoteProps) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: "#fff",
          fontFamily: "Arial, sans-serif",
          margin: 0,
        }}
      >
        <Container style={{ maxWidth: 560, margin: 0, padding: 24 }}>
          <Text style={text}>{`Hi ${recipientName},`}</Text>
          <Text style={text}>{intro}</Text>
          <Text
            style={{
              ...text,
              borderLeft: "3px solid #ccc",
              paddingLeft: 14,
              color: "#444",
            }}
          >
            <Lines value={quote} />
          </Text>
          <Text style={text}>
            <Link
              href={link.href}
              style={{ color: "#1a56db", textDecoration: "underline" }}
            >
              {link.text}
            </Link>
          </Text>
          <Text style={text}>Cadence</Text>
          <Section>
            {footer.map((line) => (
              <Text
                key={line}
                style={{
                  ...text,
                  fontSize: 13,
                  lineHeight: "20px",
                  color: "#666",
                  margin: 0,
                }}
              >
                {line}
              </Text>
            ))}
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

/** Uses `<br>`, because Outlook ignores `white-space: pre-wrap`. */
function Lines({ value }: { value: string }) {
  return value.split(/\r\n|\r|\n/).map((line, index) => (
    <Fragment key={index}>
      {index > 0 && <br />}
      {line}
    </Fragment>
  ));
}
