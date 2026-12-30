import type { Metadata, Viewport } from "next";
import { Finale, ReadingPage } from "../_components/frame";

export const metadata: Metadata = {
  title: { absolute: "TECLER help: devices, printers, M-Pesa and working offline" },
  description: "Which devices, barcode scanners and receipt printers work with TECLER, how to set up M-Pesa, and what happens when the internet drops.",
};
export const viewport: Viewport = { themeColor: "#f5f7f6" };

const TOPICS = [
  { id: "devices", name: "Devices", questions: [
    ["What can I sell on?", "A Windows, Mac or Linux computer, or an Android phone or tablet, using Chrome. Edge works on Windows too. An iPhone or iPad can sell, but needs a Bluetooth scanner because Safari can't read barcodes with the camera."],
    ["What should I buy for one counter?", "A Windows laptop or an Android tablet, a USB barcode scanner, an 80mm USB receipt printer, and a cash drawer that plugs into the printer."],
    ["Does it work on Sunmi and similar POS terminals?", "They sell and scan. Printing works only if the terminal lets Android print to its own printer, so test your model before you buy more."],
  ] },
  { id: "scanners-printers", name: "Scanners, printers and drawers", questions: [
    ["Which barcode scanners work?", "Any USB or Bluetooth scanner that types the code like a keyboard, which is how most arrive. Plug it in, open the till and scan."],
    ["Which receipt printers work?", "Any printer your device can already print to, on 58mm or 80mm paper. Install the maker's driver, set the paper size, then choose the same size in the till's settings."],
    ["Can I use a Bluetooth printer with Android?", "Yes, through a print app that supports thermal printers, such as RawBT. Test it with your exact printer first."],
    ["How do I open the cash drawer?", "Plug the drawer into the receipt printer and turn on the drawer setting in the printer's driver. It then opens with every receipt. TECLER can't open it without printing yet."],
    ["What doesn't work yet?", "Weighing scales, screens that face the customer, and printing barcode labels."],
  ] },
  { id: "payments", name: "M-Pesa and other payments", questions: [
    ["How do I take M-Pesa without setting anything up?", "The customer pays to your till number as usual. The cashier types the code from the SMS and completes the sale. This also works offline."],
    ["How do I send a prompt to the customer's phone?", "Connect your own Safaricom Daraja account under Settings, Integrations. The cashier then types the customer's number and taps Send prompt. This needs internet."],
    ["Does TECLER hold my money?", "No. Payments go straight to your own M-Pesa, card or Pesapal account."],
    ["Can a customer pay part cash and part M-Pesa?", "Yes. Choose Mixed, add the first part, and the till fills in what is left."],
    ["Can I take cards?", "Yes. Charge the card on your own machine and record it on the sale, or connect Pesapal to take cards online."],
  ] },
  { id: "offline", name: "Working offline", questions: [
    ["What happens when the internet drops?", "The till keeps selling from its own copy of your products. Sales are saved on the device and sent when the connection is back."],
    ["Could I lose a sale?", "Only if the device itself is lost, broken or wiped before its sales are sent. Connect each till at least once a day, and choose Keep data on this device during setup."],
    ["How do I know every sale arrived?", "The till shows how many are waiting. In the back office, Settings, Tills lists when each till last sent its sales."],
    ["A till was stolen. What do I do?", "Remove it under Settings, Tills. It can no longer send sales or fetch your prices."],
  ] },
  { id: "tax", name: "KRA and tax", questions: [
    ["Is TECLER connected to KRA eTIMS?", "Not yet. Signing is still being built. Until it is switched on, TECLER keeps each sale and marks it as waiting for KRA, so keep issuing eTIMS invoices the way you do now."],
    ["Does TECLER work out VAT?", "Yes. Each product has a KRA tax type, and receipts and reports show the VAT."],
  ] },
  { id: "account", name: "Your account", questions: [
    ["I forgot my password.", "Choose Forgot password on the sign-in page. We email you a link that works for one hour."],
    ["What does TECLER cost?", "KSh 10,000 a month for the whole shop, after 14 free days. The Pricing page has the details."],
    ["Where do I put my discount code?", "In the back office, under Settings, Plan and payment."],
    ["Can I bring my products from another system?", "Yes. Export them, save the sheet as CSV and import it under Products. A sample sheet is there to follow."],
  ] },
];

export default function Help() {
  return (
    <ReadingPage
      title="Help"
      intro="Setting up devices, getting paid and what to do when something goes wrong."
      end={<Finale title="See it for yourself.">The demo till answers most questions in a minute. It needs no account.</Finale>}
    >
      <div className="help wrap">
        <nav aria-label="Topics"><ul>{TOPICS.map((t) => <li key={t.id}><a href={`#${t.id}`}>{t.name}</a></li>)}</ul></nav>
        <div>
          {TOPICS.map((t) => (
            <section key={t.id} id={t.id}>
              <h2>{t.name}</h2>
              {t.questions.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
            </section>
          ))}
        </div>
      </div>
    </ReadingPage>
  );
}
