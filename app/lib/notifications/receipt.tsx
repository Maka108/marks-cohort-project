import {
  Body,
  Column,
  Container,
  Head,
  Hr,
  Html,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "react-email";

type Fact = { label: string; value: string };

type ReceiptProps = {
  /** The line an inbox shows after the subject. */
  preview: string;
  heading: string;
  facts: Fact[];
  /** The amount, set in bold below the facts. */
  total?: Fact;
  link: { text: string; href: string };
  footnote?: string;
};

const INK = "#171717";
const MUTED = "#666";
const RULE = "#d4d4d4";

const text = { fontSize: 14, lineHeight: "21px", margin: 0, color: INK };

/**
 * The email design for anything about money or access: labelled facts, then
 * one link. Values are plain text. React escapes them.
 */
export function Receipt({
  preview,
  heading,
  facts,
  total,
  link,
  footnote,
}: ReceiptProps) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: "#fff",
          fontFamily: "Helvetica, Arial, sans-serif",
          margin: 0,
          padding: 16,
        }}
      >
        <Container
          style={{
            maxWidth: 560,
            margin: "0 auto",
            border: `1px solid ${RULE}`,
            padding: "22px 24px",
          }}
        >
          <Row>
            <Column>
              <Text style={{ ...text, fontSize: 17, fontWeight: 700 }}>
                {heading}
              </Text>
            </Column>
            <Column align="right">
              <Text style={{ ...text, color: MUTED }}>Cadence</Text>
            </Column>
          </Row>
          <Hr style={{ borderColor: INK, margin: "14px 0 6px" }} />
          <Section>
            {facts.map(({ label, value }) => (
              <Row key={label}>
                <Column
                  style={{
                    width: 110,
                    verticalAlign: "top",
                    padding: "7px 12px 7px 0",
                  }}
                >
                  <Text style={{ ...text, color: MUTED }}>{label}</Text>
                </Column>
                <Column style={{ verticalAlign: "top", padding: "7px 0" }}>
                  <Text style={text}>{value}</Text>
                </Column>
              </Row>
            ))}
          </Section>
          {total && (
            <>
              <Hr style={{ borderColor: RULE, margin: "6px 0" }} />
              <Row>
                <Column>
                  <Text style={{ ...text, fontWeight: 700 }}>
                    {total.label}
                  </Text>
                </Column>
                <Column align="right">
                  <Text style={{ ...text, fontSize: 18, fontWeight: 700 }}>
                    {total.value}
                  </Text>
                </Column>
              </Row>
            </>
          )}
          <Hr style={{ borderColor: RULE, margin: "8px 0 14px" }} />
          <Link
            href={link.href}
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: INK,
              textDecoration: "underline",
            }}
          >
            {link.text}
          </Link>
          {footnote && (
            <Text
              style={{ ...text, fontSize: 13, color: MUTED, marginTop: 12 }}
            >
              {footnote}
            </Text>
          )}
        </Container>
      </Body>
    </Html>
  );
}
