# Hosted email vendors for Cadence Notifications

Research ticket: [#3](https://github.com/Maka108/marks-cohort-project/issues/3) (map [#2](https://github.com/Maka108/marks-cohort-project/issues/2)).
All sources were read on **2026-12-18**. Prices change often, so check them again before you sign up.

## Context

- Cadence stack: React Router (`react-router` 8.3.0 in `package.json`), React 19, Node, SQLite via `better-sqlite3` + Drizzle.
- Channel: email only. The vendor must be hosted, with no self-hosting.
- Volume: roughly 1k-10k Notification emails a month, all transactional (one recipient, triggered by an event).

## Two kinds of product

1. **Sending APIs** deliver the email themselves: Resend, Postmark, SendGrid and Amazon SES.
2. **Notification orchestrators** (Knock, Courier) add workflows, preferences and templates on top, but **do not deliver email themselves**. They still need a sending API behind them.
   - Knock: "deliver email notifications to downstream providers" ([Knock email docs](https://docs.knock.app/integrations/email/overview)).
   - Courier: "Courier isn't an email provider. It sends through the providers you connect" ([Courier email docs](https://www.courier.com/docs/external-integrations/email/intro)).
   - So picking an orchestrator means two vendors, two bills and two dashboards.

## Comparison

| | Resend | Postmark | SendGrid (Twilio) | Amazon SES | Knock | Courier |
|---|---|---|---|---|---|---|
| Type | Sending API | Sending API | Sending API | Sending API | Orchestrator | Orchestrator |
| Free tier | 3,000/mo, capped at 100/day, 3 domains | 100/mo, no overage | 60-day trial only, 100/day, no card | No permanent free tier: new AWS accounts get up to $200 in credits for 12 months | 10,000 messages/mo | 10,000 sends/mo |
| Price at ~10k/mo | $20/mo Pro (50k included; $0.90 per extra 1k) | $15/mo Basic (10k included; $1.80 per extra 1k); Pro $16.50 | $19.95/mo Essentials (lowest paid tier, 50k-100k) | about $1 ($0.10 per 1k) | Free up to 10k, then $250/mo Starter. **Plus** the sending API's cost | Free up to 10k; Business is $0.005/send for every send (10k ≈ $50). **Plus** the sending API's cost |
| Node/TS SDK | `resend` | `postmark` | `@sendgrid/mail` | `@aws-sdk/client-sesv2` | `@knocklabs/node` | `@trycourier/courier` |
| Templates | Native `react` prop takes a React Email component (Node only); also hosted templates with versions | Hosted templates (`sendEmailWithTemplate`); React Email guide exists | Dynamic templates; React Email guide exists | React Email guide exists | Own template editor | Own template designer |
| Deliverability | Shared IPs by default; dedicated IP needs >3,000/day on Scale or higher | Vets every new sender by hand; transactional and broadcast run on separate IP pools | Dedicated IP only on Pro ($89.95) and up | Your reputation is your own; you handle setup | Depends on the sending API | Depends on the sending API |
| Domain setup | DKIM + SPF (TXT, MX/CNAME); DMARC recommended; sending from a subdomain recommended | DKIM (TXT) + custom Return-Path (CNAME, which covers SPF); DMARC recommended | Domain Authentication (CNAMEs) required | DKIM via Easy DKIM | Uses the sending API's domain | Uses the sending API's domain |
| Unsubscribe / preferences | You build it: add a `List-Unsubscribe` header and host your own page. Topics apply only to Broadcasts | Broadcast stream must carry an opt-out link; transactional doesn't. A webhook keeps your list in sync | Unsubscribe Groups (per-type opt-out link tags) | You build it | **Hosted preference center** per user (workflows, categories, channels) + one-click unsubscribe | User Preferences product |
| Test / sandbox | `delivered@`, `bounced@`, `complained@`, `suppressed@resend.dev` simulate outcomes (count against quota) | `POSTMARK_API_TEST` token (validates, never delivers); Sandbox servers; `test@blackhole.postmarkapp.com` | `mail_settings.sandbox_mode` validates the request body | New accounts start in sandbox: verified recipients only, 200/day, 1/sec; leaving it needs a review (up to 96h). Mailbox simulator available | Sandbox mode + "Knock (testing only)" provider | Separate Test environment with its own keys |

### Sources by vendor

- **Resend**: [pricing](https://resend.com/pricing), [send with Remix / `react` prop](https://resend.com/docs/send-with-remix), [test addresses](https://resend.com/docs/dashboard/emails/send-test-emails), [add a domain](https://resend.com/docs/add-a-domain.md), [domains / subdomain advice](https://resend.com/docs/dashboard/domains/introduction), [unsubscribe for transactional](https://resend.com/docs/dashboard/emails/add-unsubscribe-to-transactional-emails.md), [dedicated IPs](https://resend.com/docs/knowledge-base/how-do-dedicated-ips-work.md)
- **Postmark**: [pricing](https://postmarkapp.com/pricing), [message streams](https://postmarkapp.com/message-streams), [account approval](https://postmarkapp.com/support/article/1084-how-does-the-account-approval-process-work), [API overview / test token](https://postmarkapp.com/developer/api/overview), [sandbox mode](https://postmarkapp.com/developer/user-guide/sandbox-mode), [send a single email (Node)](https://postmarkapp.com/developer/user-guide/send-email-with-api/send-a-single-email), [verify a domain](https://postmarkapp.com/support/article/1046-how-do-i-verify-a-domain), [homepage claims](https://postmarkapp.com/)
- **SendGrid**: [Email API pricing](https://www.twilio.com/en-us/products/email-api/pricing), [Node quickstart](https://www.twilio.com/docs/sendgrid/for-developers/sending-email/quickstart-nodejs), [group unsubscribes](https://www.twilio.com/docs/sendgrid/ui/sending-email/group-unsubscribes), [Mail Send API / sandbox_mode](https://www.twilio.com/docs/sendgrid/api-reference/mail-send/mail-send)
- **Amazon SES**: [pricing](https://aws.amazon.com/ses/pricing/), [sandbox and production access](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html). The Easy DKIM cell is from general knowledge, not checked this session
- **Knock**: [pricing](https://knock.app/pricing), [email providers](https://docs.knock.app/integrations/email/overview), [preferences](https://docs.knock.app/preferences/overview)
- **Courier**: [pricing](https://www.courier.com/pricing), [email providers](https://www.courier.com/docs/external-integrations/email/intro)
- **React Email**: [provider integrations](https://react.email/docs/integrations/overview) (Resend, Postmark, SendGrid, SES, MailerSend, Mailgun and others)

## Notes per vendor

- **Resend.** React Email ships from the same team, so the fit with a React codebase is the closest: pass `react: OrderEmail({...})`.
  - The free tier covers dev and early prod, but the 100/day cap could bite on a busy day such as a course launch. Pro is a flat $20.
  - Unsubscribe for transactional email is left to Cadence (header plus our own page). That is fine, since map #2 already lists muting per Notification type as ours to specify.
- **Postmark.** Transactional email is its whole focus. It separates transactional from broadcast infrastructure and screens senders by hand.
  - It has the strongest built-in test story (`POSTMARK_API_TEST`, sandbox servers).
  - Costs: a manual approval step (usually under 24h on weekdays) before mail can go to outside domains, and a free tier of only 100/mo. Use the test token for dev, and pay $15/mo once live.
  - Deliverability claims on its homepage are customer anecdotes, not published benchmarks.
- **SendGrid.** A capable incumbent, but there is no permanent free plan any more (only a 60-day trial), and it costs more at small scale.
  - Dedicated IPs cost $89.95+. Shared-pool deliverability on low tiers is often criticised, but that comes from third parties, not a primary source.
  - It doesn't fit better than Resend or Postmark on any axis that matters to Cadence.
- **Amazon SES.** Cheapest by far (about $1/mo), but it means more DIY: leaving the sandbox, IAM setup, bounce/complaint handling via SNS, and no hosted templates worth using.
  - It goes against the spirit of "hosted vendor, don't run infra myself".
- **Knock / Courier.** Their real value is a **hosted preference center** and per-type opt-out without building it, plus workflow logic (batching, delays).
  - Both are free up to 10k messages, but they still need Resend, Postmark or similar underneath. Knock jumps to $250/mo past the free tier.
  - Overkill for email-only at this volume, unless the spec wants Learners to manage per-Notification preferences and we'd rather not build that screen.

## Recommended shortlist

1. **Resend** (default pick). Native React Email and TypeScript fit, a generous free tier for dev and launch, a flat $20/mo, and simple DNS. Downsides: we build unsubscribe and preferences ourselves, and IPs are shared by default.
2. **Postmark**. Best transactional deliverability reputation and the best sandbox and test token. About $15/mo for 10k. Downsides: the account approval step, and React Email needs `render()` first, with no native prop.
3. **Knock in front of Resend or Postmark** (only if wanted). Choose this if the spec decides Learners, Instructors and Admins need a self-serve per-Notification preference center and we don't want to build it. Free up to 10k/mo, but it adds a second vendor.

Not shortlisted: **SendGrid** (no free plan, pricier, no advantage), **SES** (too much DIY), **Courier** (same role as Knock, with less clear preference docs).

## Open questions for the vendor-choice ticket

- Will per-Notification muting be built in Cadence (which favours plain Resend or Postmark) or bought (which favours Knock)?
- Can the 100/day Resend free cap be exceeded on launch day? If so, budget Pro from day one.
- Which sending subdomain will we use (e.g. `notify.<domain>`)? This links to the "Sender address and domain" item on map #2.
