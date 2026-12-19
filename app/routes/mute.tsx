import { eq } from "drizzle-orm";
import { data, Form, Link, useNavigation } from "react-router";
import { z } from "zod";
import type { Route } from "./+types/mute";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { db } from "~/db";
import { users } from "~/db/schema";
import { MUTE_LABELS } from "~/lib/mute-labels";
import { readMuteLink } from "~/lib/mute-link.server";
import { readMutes, setMute } from "~/lib/mute.server";
import { parseFormData } from "~/lib/validation";

const muteSchema = z.object({
  muted: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export function meta() {
  return [
    { title: "Mute emails — Cadence" },
    { name: "robots", content: "noindex" },
  ];
}

// The link says whose emails these are, so it doesn't matter who is signed in.
export async function loader({ url }: Route.LoaderArgs) {
  const { userId, type } = readMuteLink(url.searchParams);

  const person = db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  if (!person) throw data("User not found.", { status: 404 });

  return { name: person.name, type, muted: readMutes(userId)[type] };
}

export async function action({ request, url }: Route.ActionArgs) {
  const { userId, type } = readMuteLink(url.searchParams);

  const parsed = parseFormData(await request.formData(), muteSchema);
  if (!parsed.success) throw data("Invalid form.", { status: 400 });

  setMute(userId, type, parsed.data.muted);
  return { success: true };
}

export default function Mute({ loaderData }: Route.ComponentProps) {
  const { name, type, muted } = loaderData;
  const { title, detail } = MUTE_LABELS[type];
  const isSaving = useNavigation().state !== "idle";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <Link to="/" className="text-2xl font-bold tracking-tight">
            Cadence
          </Link>
          <h1 aria-live="polite" className="mt-4 text-xl font-semibold">
            {muted ? "These emails are Muted" : "Mute these emails?"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">Emails to {name}</p>
        </div>

        <Card>
          <CardContent className="space-y-4 p-6">
            <div>
              <p className="text-sm font-medium">{title}</p>
              <p className="text-sm text-muted-foreground">{detail}</p>
            </div>
            {/* With no `action`, this posts to the link's own address. */}
            <Form method="post">
              <Button
                type="submit"
                name="muted"
                value={String(!muted)}
                variant={muted ? "outline" : "default"}
                className="w-full"
                disabled={isSaving}
              >
                {muted ? "Undo" : "Mute"}
              </Button>
            </Form>
          </CardContent>
        </Card>

        <p className="mt-4 text-center text-sm text-muted-foreground">
          Emails about money and access are always sent.
        </p>
      </div>
    </div>
  );
}
