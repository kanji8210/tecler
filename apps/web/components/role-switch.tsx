import { ROLE_PRESETS, type Role } from "@tecler/platform";
import { SWITCHABLE } from "@/lib/act-as";

/** Sidebar control: work as a lower role, or go back to your own. Plain forms, so it works without JavaScript. */
export function RoleSwitch({ realRole, actingAs }: { realRole: Role; actingAs: Role | null }) {
  const options = SWITCHABLE[realRole];
  if (options.length === 0) return null;
  return (
    <details className="group mx-3 rounded-lg bg-white/5 text-sm" open={Boolean(actingAs) || undefined}>
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between px-3 text-white/80 hover:text-white">
        <span>{actingAs ? `Working as ${ROLE_PRESETS[actingAs].label}` : "Switch role"}</span>
        <span aria-hidden="true" className="transition-transform group-open:rotate-180">▾</span>
      </summary>
      <div className="flex flex-col gap-1 p-2 pt-0">
        {actingAs && (
          <form action="/api/act-as" method="post">
            <input type="hidden" name="role" value="" />
            <button type="submit" className="w-full rounded-md bg-amber px-3 py-2 text-left font-semibold text-teal-deep hover:brightness-95">
              Back to {ROLE_PRESETS[realRole].label}
            </button>
          </form>
        )}
        {options
          .filter((r) => r !== actingAs)
          .map((r) => (
            <form key={r} action="/api/act-as" method="post">
              <input type="hidden" name="role" value={r} />
              <button type="submit" className="w-full rounded-md px-3 py-2 text-left text-white/80 hover:bg-white/10 hover:text-white">
                Work as {ROLE_PRESETS[r].label}
              </button>
            </form>
          ))}
      </div>
    </details>
  );
}

/** Top-of-page reminder while switched, so nobody forgets they're working with fewer rights. */
export function ActingBanner({ realRole, actingAs }: { realRole: Role; actingAs: Role }) {
  return (
    <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal/30 bg-teal/10 p-3 text-sm">
      <p>
        You&apos;re working as <span className="font-semibold">{ROLE_PRESETS[actingAs].label}</span>, with that role&apos;s rights and limits. Everything is still recorded under your name.
      </p>
      <form action="/api/act-as" method="post">
        <input type="hidden" name="role" value="" />
        <button type="submit" className="rounded-lg bg-teal px-3 py-1.5 font-semibold text-white hover:bg-teal-deep">Back to {ROLE_PRESETS[realRole].label}</button>
      </form>
    </div>
  );
}
