// PROTOTYPE. Throwaway, do not merge. Wayfinder ticket #7.
// Three variants of the seven first-release Notification emails, switchable via
// ?variant=A|B|C on /prototype/notification-emails. Nothing is sent.
import { useEffect } from "react";
import { data, useSearchParams } from "react-router";
import { render } from "react-email";
import type { Route } from "./+types/prototype.notification-emails";
import { events } from "~/prototype-emails/data";
import { variantA } from "~/prototype-emails/variant-a";
import { variantB } from "~/prototype-emails/variant-b";
import { variantC } from "~/prototype-emails/variant-c";
import { cn } from "~/lib/utils";

const names = { A: "Plain note", B: "One big button", C: "Facts first" } as const;
type VariantKey = keyof typeof names;
const keys = Object.keys(names) as VariantKey[];

export async function loader() {
  if (process.env.NODE_ENV === "production") throw data("Not found", { status: 404 });
  const sets = { A: variantA, B: variantB, C: variantC };
  const out = {} as Record<VariantKey, { from: string; subject: string; preview: string; html: string }[]>;
  for (const k of keys) {
    out[k] = await Promise.all(
      events.map(async (e) => {
        const { body, ...rest } = sets[k][e.key];
        return { ...rest, html: await render(body) };
      })
    );
  }
  return out;
}

export default function NotificationEmailsPrototype({ loaderData }: Route.ComponentProps) {
  const [params, setParams] = useSearchParams();
  const raw = params.get("variant") as VariantKey;
  const variant = keys.includes(raw) ? raw : "A";
  const index = Math.max(0, events.findIndex((e) => e.key === params.get("email")));
  const phone = params.get("width") === "phone";
  const emails = loaderData[variant];
  const email = emails[index];

  const set = (key: string, value: string) =>
    setParams((prev) => { prev.set(key, value); return prev; }, { replace: true, preventScrollReset: true });
  const cycle = (step: number) =>
    set("variant", keys[(keys.indexOf(variant) + step + keys.length) % keys.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
      if (e.key === "ArrowLeft") cycle(-1);
      if (e.key === "ArrowRight") cycle(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="flex min-h-screen flex-col bg-white pb-24 text-neutral-900 md:h-screen md:flex-row md:pb-0">
      <nav className="shrink-0 overflow-y-auto border-r border-neutral-200 md:w-80 md:pb-24" aria-label="Emails">
        {events.map((e, i) => (
          <button
            key={e.key}
            onClick={() => set("email", e.key)}
            aria-current={i === index}
            className={cn("block w-full border-b border-neutral-200 px-4 py-3 text-left text-sm hover:bg-neutral-50", i === index && "bg-blue-50 hover:bg-blue-50")}
          >
            <span className="block truncate font-semibold">{emails[i].from}</span>
            <span className="block truncate">{emails[i].subject}</span>
            <span className="block truncate text-neutral-500">{emails[i].preview}</span>
            <span className="mt-1 block text-xs text-neutral-500">{e.name} → {e.to}</span>
          </button>
        ))}
      </nav>
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-neutral-200 px-6 py-4">
          <div className="flex items-start justify-between gap-4">
            <h1 className="text-xl font-semibold">{email.subject}</h1>
            <button onClick={() => set("width", phone ? "full" : "phone")} className="shrink-0 rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50">
              {phone ? "Full width" : "Phone width"}
            </button>
          </div>
          <p className="mt-1 text-sm text-neutral-600">From <b>{email.from}</b> to {events[index].to}</p>
          {events[index].note && (
            <p className="mt-3 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900">Prototype note: {events[index].note}</p>
          )}
        </header>
        <iframe
          title={email.subject}
          srcDoc={email.html}
          sandbox=""
          className={cn("min-h-[600px] flex-1 bg-white", phone ? "mx-auto w-[375px] border-x border-neutral-300" : "w-full")}
        />
      </main>
      <div className="fixed bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-fuchsia-700 p-1.5 text-sm font-semibold text-white shadow-xl">
        <button onClick={() => cycle(-1)} aria-label="Previous variant" className="size-9 rounded-full hover:bg-fuchsia-800">←</button>
        <span className="min-w-44 text-center">{variant} ({names[variant]})</span>
        <button onClick={() => cycle(1)} aria-label="Next variant" className="size-9 rounded-full hover:bg-fuchsia-800">→</button>
      </div>
    </div>
  );
}
