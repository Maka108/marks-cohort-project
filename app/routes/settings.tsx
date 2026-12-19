import { useRef, useEffect } from "react";
import { useFetcher } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import type { Route } from "./+types/settings";
import { redirectToLogin } from "~/lib/login-redirect";
import {
  MUTABLE_TYPES,
  readMutes,
  setMute,
  type MutableType,
} from "~/lib/mute.server";
import { getCurrentUserId } from "~/lib/session";
import { parseFormData } from "~/lib/validation";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import {
  UserRole,
  RefundStatus,
  users,
  courses,
  purchases,
  refunds,
} from "~/db/schema";
import { AlertTriangle } from "lucide-react";
import { data, isRouteErrorResponse, Link } from "react-router";
import { db } from "~/db";
import { and, eq } from "drizzle-orm";
import { cn, formatPrice } from "~/lib/utils";

const settingsSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("save-profile"),
    name: z.string().trim().min(1, "Name cannot be empty."),
    bio: z.string().trim().optional(),
  }),
  z.object({
    intent: z.literal("set-mute"),
    type: z.enum(MUTABLE_TYPES),
    muted: z.enum(["true", "false"]).transform((value) => value === "true"),
  }),
]);

const MUTE_LABELS: Record<MutableType, { title: string; detail: string }> = {
  newQuestion: {
    title: "New questions",
    detail: "When someone asks a question on one of your courses.",
  },
  reply: {
    title: "Replies",
    detail: "When someone replies to a question you asked.",
  },
};

/** Only Instructors are sent questions, so only they can Mute them. */
function getMutableTypes(role: UserRole) {
  return MUTABLE_TYPES.filter(
    (type) => type !== "newQuestion" || role === UserRole.Instructor
  );
}

export function meta() {
  return [
    { title: "Settings — Cadence" },
    { name: "description", content: "Edit your profile details" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const currentUserId = await getCurrentUserId(request);

  if (!currentUserId) throw redirectToLogin(request);

  const currentUser = db
    .select()
    .from(users)
    .where(eq(users.id, currentUserId))
    .get();

  if (!currentUser) {
    throw data("User not found.", { status: 404 });
  }

  const pendingRefundRequests = db
    .select({
      id: refunds.id,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      amountPaid: purchases.amountPaid,
      reason: refunds.reason,
      requestedAt: refunds.requestedAt,
    })
    .from(refunds)
    .innerJoin(purchases, eq(refunds.purchaseId, purchases.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .where(
      and(
        eq(purchases.userId, currentUserId),
        eq(refunds.status, RefundStatus.Requested)
      )
    )
    .all();

  const mutes = readMutes(currentUser.id);

  return {
    mutes: getMutableTypes(currentUser.role).map((type) => ({
      type,
      muted: mutes[type],
    })),
    user: {
      id: currentUser.id,
      name: currentUser.name,
      email: currentUser.email,
      bio: currentUser.bio,
      role: currentUser.role,
    },
    pendingRefundRequests,
  };
}

export async function action({ request }: Route.ActionArgs) {
  const currentUserId = await getCurrentUserId(request);

  if (!currentUserId) {
    throw data("You must be logged in.", { status: 401 });
  }

  const currentUser = db
    .select()
    .from(users)
    .where(eq(users.id, currentUserId))
    .get();
  if (!currentUser) {
    throw data("User not found.", { status: 404 });
  }

  const formData = await request.formData();
  const parsed = parseFormData(formData, settingsSchema);

  if (!parsed.success) {
    return data({ errors: parsed.errors }, { status: 400 });
  }

  if (parsed.data.intent === "set-mute") {
    const { type, muted } = parsed.data;
    if (!getMutableTypes(currentUser.role).includes(type)) {
      throw data("Only Instructors can Mute new questions.", { status: 403 });
    }
    setMute(currentUser.id, type, muted);
    return { success: true };
  }

  const { name, bio } = parsed.data;

  db
    .update(users)
    .set({ name, email: currentUser.email, bio: bio || null })
    .where(eq(users.id, currentUser.id))
    .returning()
    .get();
  return { success: true };
}

export default function Settings({ loaderData }: Route.ComponentProps) {
  const { user, mutes, pendingRefundRequests } = loaderData;
  const fetcher = useFetcher();
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.success) {
      toast.success("Profile updated successfully.");
    }
    if (fetcher.state === "idle" && fetcher.data?.errors) {
      const firstError = Object.values(fetcher.data.errors)[0] as string | undefined;
      if (firstError) toast.error(firstError);
    }
  }, [fetcher.state, fetcher.data]);

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      {/* Breadcrumb */}
      <nav className="mb-6 text-sm text-muted-foreground">
        <Link to="/" className="hover:text-foreground">
          Home
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">Settings</span>
      </nav>

      <div className="mb-8">
        <h1 className="text-3xl font-bold">Settings</h1>
        <p className="mt-1 text-muted-foreground">
          Update your profile and choose which emails you get
        </p>
      </div>

      <Card className="max-w-md">
        <CardHeader>
          <h2 className="text-lg font-semibold">Profile</h2>
        </CardHeader>
        <CardContent>
          <fetcher.Form method="post" className="space-y-4">
            <input type="hidden" name="intent" value="save-profile" />
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                ref={nameInputRef}
                id="name"
                name="name"
                type="text"
                defaultValue={user.name}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={user.email}
                disabled
                className="text-muted-foreground"
              />
              <p className="text-xs text-muted-foreground">
                Email cannot be changed.
              </p>
            </div>
            {user.role === UserRole.Instructor && (
              <div className="space-y-2">
                <Label htmlFor="bio">Bio</Label>
                <Textarea
                  id="bio"
                  name="bio"
                  rows={4}
                  defaultValue={user.bio ?? ""}
                  placeholder="Tell students about yourself..."
                />
                <p className="text-xs text-muted-foreground">
                  Your bio is shown on your course pages.
                </p>
              </div>
            )}
            <Button
              type="submit"
              disabled={fetcher.state !== "idle"}
            >
              {fetcher.state !== "idle" ? "Saving..." : "Save Changes"}
            </Button>
          </fetcher.Form>
        </CardContent>
      </Card>

      <Card className="mt-8 max-w-md">
        <CardHeader>
          <h2 className="text-lg font-semibold">Notifications</h2>
          <p className="text-sm text-muted-foreground">
            Turn a switch off to Mute that email. Emails about money and access
            are always sent.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {mutes.map(({ type, muted }) => (
            <MuteSwitch key={type} type={type} muted={muted} />
          ))}
        </CardContent>
      </Card>

      {pendingRefundRequests.length > 0 && (
        <Card className="mt-8 max-w-md">
          <CardHeader>
            <h2 className="text-lg font-semibold">Refund requests</h2>
            <p className="text-sm text-muted-foreground">
              {pendingRefundRequests.length === 1
                ? "One Refund request is Pending."
                : `${pendingRefundRequests.length} Refund requests are Pending.`}
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {pendingRefundRequests.map((refundRequest) => (
              <div key={refundRequest.id} className="rounded-md border p-3">
                <div className="flex items-start justify-between gap-3">
                  <Link
                    to={`/courses/${refundRequest.courseSlug}`}
                    className="font-medium hover:underline"
                  >
                    {refundRequest.courseTitle}
                  </Link>
                  <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                    Pending
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatPrice(refundRequest.amountPaid)} · made{" "}
                  {new Date(refundRequest.requestedAt).toLocaleDateString()}
                </p>
                <p className="mt-2 text-sm">{refundRequest.reason}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** On means the email is sent. Off means it is Muted. Saves when pressed. */
function MuteSwitch({ type, muted }: { type: MutableType; muted: boolean }) {
  const fetcher = useFetcher();
  const { title, detail } = MUTE_LABELS[type];
  const saving = fetcher.formData?.get("muted");
  const isMuted = saving ? saving === "true" : muted;

  return (
    <fetcher.Form
      method="post"
      className="flex items-center justify-between gap-4"
    >
      <input type="hidden" name="intent" value="set-mute" />
      <input type="hidden" name="type" value={type} />
      <div>
        <p id={`${type}-title`} className="text-sm font-medium">
          {title}
        </p>
        <p id={`${type}-detail`} className="text-sm text-muted-foreground">
          {detail}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span aria-hidden className="text-xs text-muted-foreground">
          {isMuted ? "Muted" : "On"}
        </span>
        <button
          type="submit"
          role="switch"
          name="muted"
          value={String(!isMuted)}
          aria-checked={!isMuted}
          aria-labelledby={`${type}-title`}
          aria-describedby={`${type}-detail`}
          className={cn(
            "inline-flex h-6 w-11 items-center rounded-full p-0.5 outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
            isMuted ? "bg-input" : "bg-primary"
          )}
        >
          <span
            className={cn(
              "size-5 rounded-full bg-background shadow-sm transition-transform",
              !isMuted && "translate-x-5"
            )}
          />
        </button>
      </div>
    </fetcher.Form>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "Something went wrong";
  let message = "An unexpected error occurred.";

  if (isRouteErrorResponse(error)) {
    if (error.status === 401) {
      title = "Sign in required";
      message =
        typeof error.data === "string"
          ? error.data
          : "Please select a user from the DevUI panel.";
    } else if (error.status === 404) {
      title = "User not found";
      message =
        typeof error.data === "string" ? error.data : "User not found.";
    } else {
      title = `Error ${error.status}`;
      message =
        typeof error.data === "string" ? error.data : error.statusText;
    }
  }

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="text-center">
        <AlertTriangle className="mx-auto mb-4 size-12 text-muted-foreground" />
        <h1 className="mb-2 text-2xl font-bold">{title}</h1>
        <p className="mb-6 text-muted-foreground">{message}</p>
        <div className="flex items-center justify-center gap-3">
          <Link to="/">
            <Button>Go Home</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
