import { backupsReady } from "@/lib/backup-storage";

/** What works today and what doesn't yet. Move a line up only when it is live in the app. */
const TODAY = [
  "Selling offline, with sales sent when the internet is back",
  "Cash, card, M-Pesa and split payments",
  "Barcode scanners, phone cameras and receipt printers",
  "Orders, deliveries, returns and supplier bills",
  "Customers who buy on credit, with statements",
  "Refunds, breakages and end-of-shift cash count",
  "Forecasts and a reorder list for each branch",
  "Products brought in from Excel",
];
const BACKUP = ["Nightly backup for each shop", "A copy of your own records every night, on the KSh 12,000 plan."];
const NEXT = [
  ["KRA eTIMS signing", "Until it is switched on, TECLER keeps each sale and marks it as waiting for KRA."],
  ["Stock takes", "Count sheets, with the differences for you to approve."],
  ["Transfers between branches", "With a note that follows the goods."],
];

export function Ready({ only }: { only?: "next" }) {
  return (
    <section className="ready">
      <div className={only ? "wrap" : "wrap ready-grid"} data-line="ready">
        {!only && <div>
          <h2>Works today</h2>
          <ul className="works">{TODAY.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>}
        <div>
          <h2>Still being built</h2>
          <dl>{(backupsReady() ? NEXT : [BACKUP, ...NEXT]).map(([name, what]) => <div key={name}><dt>{name}</dt><dd>{what}</dd></div>)}</dl>
        </div>
      </div>
    </section>
  );
}
