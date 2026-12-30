import type { Metadata, Viewport } from "next";
import { Finale, ReadingPage } from "../_components/frame";
import { visitorsOnly } from "../_lib/visitor";

export const metadata: Metadata = {
  title: { absolute: "How TECLER works, from sign-up to cash count" },
  description: "Set up a Kenyan shop on TECLER: add products, turn a phone or computer into a till, connect M-Pesa, add staff and start selling.",
};
export const viewport: Viewport = { themeColor: "#f5f7f6" };

const STEPS = [
  { name: "Create your shop", text: "Sign up with your email and name the shop. TECLER makes your first branch, and you can add more later.", have: "An email address" },
  { name: "Put in your products", text: "Add them one by one, scanning each barcode, or bring in a whole list from Excel or Google Sheets. TECLER checks every row before anything is saved.", have: "Names and prices. Barcodes, cost prices and opening stock help" },
  { name: "Turn a device into a till", text: "Sign in on the phone, tablet or computer you'll sell from, give the till a name and install TECLER on it. Your products download to the device, so it sells without internet from then on.", have: "Chrome or Edge, or Safari on an iPhone or iPad" },
  { name: "Connect how you get paid", text: "Cash, card on your own machine and typed M-Pesa codes work straight away. To send M-Pesa prompts to a customer's phone, connect your own Safaricom Daraja account. The money goes to you, never through TECLER.", have: "Your M-Pesa till or paybill, and Daraja keys if you want prompts" },
  { name: "Add your staff", text: "Give each person their own sign-in and a role: manager, supervisor, cashier, stock clerk or accountant. Choose which branches they work in and change what they can do at any time.", have: "Their name and email" },
  { name: "Start the shift and sell", text: "The cashier enters the cash in the drawer, then scans, takes payment and prints the receipt. Each sale comes off the stock and shows on your phone once the till is online.", have: "A scanner and a receipt printer, if you use them" },
  { name: "Count the cash", text: "At the end of the shift the cashier counts the drawer. TECLER shows what should be there and whether it is short or over, and keeps the report.", have: null },
];

export default async function HowItWorks() {
  await visitorsOnly();
  return (
    <ReadingPage
      title="From sign-up to your first cash count."
      intro="You can set TECLER up yourself, on devices you already own. Do the steps in this order and you can start selling after the third."
      end={<Finale title="Start with step one.">You can also try the till first. It has demo products and needs no account.</Finale>}
    >
      <ol className="steps wrap">
        {STEPS.map((s) => (
          <li key={s.name}>
            <h2>{s.name}</h2>
            <p>{s.text}</p>
            {s.have && <p className="have"><b>Have ready:</b> {s.have}</p>}
          </li>
        ))}
      </ol>
    </ReadingPage>
  );
}
