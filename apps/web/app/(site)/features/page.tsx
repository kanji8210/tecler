import type { Metadata, Viewport } from "next";
import { Finale, ReadingPage } from "../_components/frame";
import { Ready } from "../_components/ready";
import { visitorsOnly } from "../_lib/visitor";

export const metadata: Metadata = {
  title: { absolute: "TECLER features: selling, stock, buying, credit and staff" },
  description: "What TECLER does for a Kenyan shop: offline tills, M-Pesa and split payments, stock and reorder forecasts, suppliers, credit customers and staff roles.",
};
export const viewport: Viewport = { themeColor: "#f5f7f6" };

const AREAS = [
  { name: "Selling", lead: "A till on any phone, tablet or computer, with or without internet.", items: [
    ["Scan or search", "USB and Bluetooth scanners, the phone camera, or type a name."],
    ["Every way to pay", "Cash with change worked out, M-Pesa, card, Pesapal, or a mix in one sale."],
    ["Receipts", "Print on 58mm or 80mm rolls, even offline, and reprint the last one."],
    ["Shifts", "Opening float, cash count and a report of what is short or over."],
    ["Refunds", "Full or part refunds with a reason, within each person's limit."],
  ] },
  { name: "Stock", lead: "Every sale, delivery, return and breakage moves the count.", items: [
    ["Reorder list", "What to order, how much and by when, for each branch."],
    ["Forecasts", "Expected sales for the next 14 days, from your own history."],
    ["Dead stock", "Products with no sale in 60 days, so money isn't left on the shelf."],
    ["Losses", "Spoilage, breakage, expiry and theft recorded at cost."],
  ] },
  { name: "Buying", lead: "Keep suppliers, deliveries and bills in one trail.", items: [
    ["Purchase orders", "Numbered orders you can print and receive in parts."],
    ["Deliveries", "Goods received notes that update stock and cost prices."],
    ["Bills", "Each supplier invoice checked against what was delivered."],
    ["What you owe", "Balances by supplier and how late each one is."],
  ] },
  { name: "Customers", lead: "For the people and businesses who buy on account.", items: [
    ["Credit limits", "Set by a manager and checked on every invoice."],
    ["Statements", "What each customer owes, ready to print."],
    ["Payments", "Receipts matched to the oldest invoice first."],
  ] },
  { name: "Staff and control", lead: "Six roles, from owner to stock clerk. Everyone signs in as themselves.", items: [
    ["Your own rules", "Change what any one person can see or do."],
    ["Limits", "How much discount or refund each person can give."],
    ["Activity record", "Who changed what, and when."],
    ["Lost devices", "Remove a till from the back office and it can't send sales or fetch prices."],
  ] },
];

export default async function Features() {
  await visitorsOnly();
  return (
    <ReadingPage
      title="What TECLER does in your shop."
      intro="One system for the counter, the stock room and the back office. Everything on this page works today, unless it is listed as still being built."
      end={<Finale title="Try it on your own counter.">Sell a few demo products first, or create your shop and bring in your own.</Finale>}
    >
      <div className="areas wrap">
        {AREAS.map((a) => (
          <section key={a.name}>
            <div><h2>{a.name}</h2><p>{a.lead}</p></div>
            <dl>{a.items.map(([name, what]) => <div key={name}><dt>{name}</dt><dd>{what}</dd></div>)}</dl>
          </section>
        ))}
      </div>
      <Ready only="next" />
    </ReadingPage>
  );
}
