import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { billingDay, needsReminder, type BillingState } from "@/lib/billing";

/** Tells the owner their trial or paid time is ending or over. It never blocks anything. */
export function BillingBanner({ state }: { state: BillingState }) {
  if (!needsReminder(state)) return null;
  const [title, text] =
    state.kind === "due"
      ? [`${state.paidBefore ? "Your TECLER payment is due." : "Your free trial has ended."}`, `${state.paidBefore ? "Your last payment covered you" : "It ran"} until ${billingDay(state.since)}. Your shop and tills keep working. We'll be in touch about payment.`]
      : [
          `${state.kind === "trial" ? "Your free trial ends" : "Your TECLER payment runs out"} ${state.daysLeft <= 1 ? "within a day" : `in ${state.daysLeft} days`}.`,
          `The last day is ${billingDay(state.until)}. We'll be in touch about payment.`,
        ];
  return (
    <div role="status" className="mb-6 flex items-start gap-3 rounded-2xl border border-amber/60 bg-amber/10 p-4 sm:items-center">
      <CalendarClock aria-hidden="true" className="shrink-0 text-teal-deep" size={22} />
      <p className="flex-1 text-sm"><span className="font-semibold">{title}</span> {text} <Link href="/app/settings/plan" className="whitespace-nowrap text-teal underline">See plan and payment</Link></p>
    </div>
  );
}
