import type { Metadata, Viewport } from "next";
import { BACKUP_MONTHLY_PRICE, MONTHLY_PRICE, TRIAL_DAYS, ksh } from "@/lib/billing";
import { backupsReady } from "@/lib/backup-storage";
import { Finale, ReadingPage } from "../_components/frame";
import { visitorsOnly } from "../_lib/visitor";

export const metadata: Metadata = {
  title: { absolute: `TECLER pricing: ${ksh(MONTHLY_PRICE)} a month after ${TRIAL_DAYS} free days` },
  description: `One price for the whole shop: every branch, till and person. ${TRIAL_DAYS} days free, no card needed.`,
};
export const viewport: Viewport = { themeColor: "#f5f7f6" };

const TERMS = [
  ["Do I pay for each till?", "No. The price covers the whole shop, with all its branches, tills and staff."],
  [`What happens after ${TRIAL_DAYS} days?`, "You see a reminder in the back office and we contact you about payment. Your tills don't stop by themselves."],
  ["Do I need a card to start?", "No. You need a name, an email and a password."],
  ["I have a discount code.", "Create your shop, then type the code under Settings, Plan and payment. The new price shows straight away."],
  ["Does TECLER take a cut of my sales?", "No. M-Pesa and card payments go to your own accounts. Safaricom, your bank or Pesapal may charge their usual fees."],
  ["What else will I need to buy?", "Nothing if you have a phone or a computer. A barcode scanner and a receipt printer make a counter faster."],
];

export default async function Pricing() {
  await visitorsOnly();
  return (
    <ReadingPage
      title="One price for the whole shop."
      intro={`Every feature, every branch, every till and everyone who works there. The first ${TRIAL_DAYS} days are free.`}
      end={<Finale title={`Start your ${TRIAL_DAYS} days.`}>Bring in your products and sell from your own counter before you pay anything.</Finale>}
    >
      <div className="plans wrap">
        <section>
          <h2>TECLER</h2>
          <p className="price">{ksh(MONTHLY_PRICE)}<small>a month</small></p>
          <p>The till, stock, buying, credit customers, staff and reports. Nothing is held back for a bigger plan.</p>
          <a className="btn btn-night" href="/sign-up">Start {TRIAL_DAYS} days free</a>
        </section>
        <section>
          <h2>TECLER with backup</h2>
          <p className="price">{ksh(BACKUP_MONTHLY_PRICE)}<small>a month</small></p>
          <p>Everything in TECLER, plus a nightly copy of your shop&apos;s own records. Each copy is kept for 30 days, and you can download it as spreadsheets.</p>
          {backupsReady()
            ? <p className="soon">Start free, then switch it on under Settings, Plan and payment.</p>
            : <p className="soon">Still being built. Start with TECLER and add it when it&apos;s ready.</p>}
        </section>
      </div>
      <section className="terms wrap">
        <h2>Before you start</h2>
        <dl>{TERMS.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
      </section>
    </ReadingPage>
  );
}
