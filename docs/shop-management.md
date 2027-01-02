# Running a whole shop: what TECLER covers and what's missing

A Kenyan duka or mini-mart needs to buy, receive, store, sell, account for losses, pay people and stay right with KRA. This page lists what TECLER does today and what is still missing, in the order we suggest building it.

## Added in this round

| Area | What works |
| --- | --- |
| **Registration** | Shop profile (shop name, registered name, KRA PIN, VAT status, address, phone, email, receipt footer) printed on every document. Add branches with their KRA branch id. Supplier register (KRA PIN checked, payment terms). Customer register (phone normalised to 2547…, KRA PIN for tax invoices, credit limit set by managers). |
| **Buying** | Purchase orders (LPO) numbered `PO-00001`, marked sent or cancelled, received in one or more deliveries. |
| **Goods received** | GRN `GRN-00001` with supplier invoice and delivery note numbers, batch and expiry per line, against an order or without one. Updates cost prices by default. |
| **Returns to supplier** | `RTS-00001`, by reason (damaged, expired, wrong item, quality, slow moving). Stock leaves at once; the return stays "awaiting credit" until it is closed as credited (with the supplier's credit note number) or replaced. Supplier list shows the money waiting on credits. Can't return more than is in stock. |
| **Supplier bills** | Enter each supplier invoice as `BILL-00001` and tick the deliveries (GRNs) it charges for. The due date comes from the supplier's payment terms. The screen flags an invoice that doesn't match its deliveries, the same supplier invoice can't be entered twice, and a delivery can't be on two bills. A bill with no payment can be voided. |
| **Supplier payments** | `PAY-00001` by M-Pesa, bank, cheque or cash, with the code or reference. A payment settles the oldest bills first, or a chosen bill; anything left is held on account and can be applied to the next bill. A voided payment makes its bills owed again. Prints as a payment voucher. |
| **Owed to suppliers** | Balance per supplier split into not yet due, 1–30, 31–60, 61–90 and over 90 days late, less credited returns and money on account, plus deliveries with no invoice entered yet. Each supplier has a printable statement of account with a running balance. |
| **Invoices on credit** | Invoice a registered customer from the back office. It is recorded as a sale (stock goes down, it is signed with KRA eTIMS like any sale) with the total on the customer's account, due after the customer's payment terms (30 days unless set). The customer's credit limit is checked against what they already owe. Printed tax invoices show the due date and the amount still due. |
| **Deliveries** | Delivery notes `DN-00001` made from a sale or credit invoice: address, phone, date, driver and vehicle. One sale can go out on several notes, never for more than was sold less refunds. A note goes from preparing to on the way, then is closed with what the customer kept, who received it, and a signature on the screen or a photo of the signed paper, or as not delivered with the reason. Goods not accepted show under "Still to send" until they are delivered, refunded or dropped. Delivery notes never move stock: the sale already did. Prints a customer's copy and a shop's copy, without prices unless asked. A closed note can't be changed; a missing photo can be added once. Signatures and photos are kept in the database, not in the nightly spreadsheet backup. |
| **Customer payments** | Receipts `RCT-00001` by M-Pesa, cash, bank, cheque or card. A payment settles the oldest invoices first, or a chosen invoice; anything extra stays on account for the next invoice. Payments can be voided. Prints as a payment receipt. |
| **Owed by customers** | Balance per customer split into not yet due, 1–30, 31–60, 61–90 and over 90 days late, with money paid ahead and credit limits, and a printable customer statement with a running balance. |
| **Spoilage and breakages** | Write-offs `ADJ-00001` for spoilage, breakage, expiry, damage, theft, own use; managers can also add found stock or correct counts. Valued at cost, with a 30-day loss summary by reason. |
| **Charging breakages to staff** | A manager can charge a loss to a staff member at cost, selling price or a set amount. The charge stays open while the person's explanation is recorded, then is marked deducted, paid or waived. Every step is in the audit log. |
| **Till receipts** | Receipts print from the till on 58mm or 80mm rolls, built from the sale saved on the device so they print offline. Auto-print after each sale, reprint the last receipt (marked as a copy), and a test print. |
| **Barcode scanning** | USB and Bluetooth scanners (keyboard mode) at the till and in the product form; the phone camera in Chrome on Android, ChromeOS and Mac. |
| **Shifts and cash-up** | `Z-00001`: the cashier starts a shift with the float, and ends it with the cash counted once queued sales have synced. The Z-report shows sales, refunds, takings by method, cash expected, counted and short or over, and prints on the till roll or from Sales, Shifts. Managers and supervisors can close a shift left open. |
| **Refunds** | From a sale's page, refund some or all of each item, by cash, M-Pesa (with the code) or card reversal, with a reason. Checks what's left to refund and the person's refund limit; stock goes back and a credit note is recorded. For an invoice on a customer's account the credit note comes off what they owe; money already paid for the goods is freed for their other invoices. Tills can no longer push a credit note without refund rights. |
| **Product import** | CSV from Excel or Google Sheets: name, barcode, price, cost, tax type (letters, "16%", "exempt"...), unit, section, opening stock and reorder level. Each row is checked first, with problems listed by line. Products already in TECLER are updated, not duplicated, and their stock is left alone. |
| **Documents** | Printable (and "Save as PDF") documents with the shop letterhead: Local Purchase Order, Goods Received Note, Goods Return / Debit Note, Stock Write-off Note, Staff Charge Note, and for every sale a thermal 80mm receipt, A4 invoice, credit note and its delivery notes. An invoice is only titled “Tax Invoice” once KRA has signed it; the first print of a signed invoice is the original and later ones say “Copy”. Credit notes quote the original invoice. Numbers are gapless per shop and type. |

Access rights: stock clerks and supervisors can receive goods, return to suppliers and record write-offs; only managers can add stock back, raise orders, register suppliers, close supplier credits, enter supplier bills and payments, and charge staff. Anyone with procurement access, accountants included, can see bills, payments, balances and statements. Only managers can invoice on credit and record customer payments; anyone with CRM access can see invoices, balances and customer statements. Cashiers can register customers and deliver their own sales. Anyone with “user” access to sales can send deliveries out and close them; stock clerks need that access first.

### A note on charging staff

Kenya's Employment Act (section 19) only allows a wage deduction for loss or damage caused by the employee's wilful default, after they have had a chance to explain, and all deductions together may not exceed two-thirds of their wages. That's why a charge starts open, keeps the person's explanation, and is never deducted automatically. Check with your HR adviser before deducting.

## Still missing, in suggested order

### 1. Stock control (next)
- **Stock takes**: count sheets per shelf or category, blind counts, variance report and approval, posted as one adjustment.
- **Transfers between branches** with a transfer note, in transit until the other branch receives it.
- **Units and packs**: buy by carton or bale, sell by piece; open a carton into pieces.
- **Batch and expiry stock**: GRNs capture batch and expiry already; next is stock by batch, near-expiry alerts and first-expiry-first-out.
- **Product setup**: categories, brands, variants (size, colour), product images, barcode label printing. (Import from a spreadsheet is done.)
- **Write-off approvals** above an amount set by the owner.

### 2. Selling
- **Refunds at the till** (refunds are in the back office now).
- **Shifts, more**: cash drops during the shift, counting M-Pesa against the statement, a blind count option, and charging a shortage to the cashier in one step.
- **Credit sales at the till**: invoices on credit, payments received, ageing and statements are done in the back office; the till still needs a customer picker so a "credit" payment lands on the customer's account.
- **Quotations and pro-forma invoices** that turn into a sale.
- **Price lists and promotions**: wholesale prices, quantity breaks, happy hour, loyalty points.
- **Direct printing** to Android POS terminals' built-in printers, opening the cash drawer without a receipt, and barcode labels.

### 3. Paying suppliers
- Done: supplier bills matched to GRNs, payments, balances owed, ageing and statements (see above).
- Still to do: pay straight from the app by M-Pesa B2B or bank, apply a credit note to a chosen bill, and landed cost (transport) spread over the delivery.

### 4. Money and reports
- Expenses and petty cash, a cash book, M-Pesa and bank reconciliation.
- Daily sales summary, profit and loss, stock valuation, VAT summary for the VAT return.

### 5. KRA eTIMS
- Signing sales and QR codes on receipts (already planned).
- Item registration with KRA, and reporting purchases, imports and stock movements (receipts, returns, write-offs) to eTIMS as OSCU requires. The movements added here are what will be reported.

### 6. Sending documents
- Send any document by email, SMS link or WhatsApp; server-side PDFs; customer and supplier statements.

### 7. Getting started
- A first-run wizard: KRA PIN, branches, import products and opening stock from Excel, invite staff by SMS.
