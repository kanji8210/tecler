# What a tax-compliant Kenyan POS needs in 2026

10 December 2026 · Dennis

A good Kenyan POS in 2026 is an eTIMS-integrated system: every sale is signed by KRA (through OSCU or VSCU) and printed with a QR code, every item carries a KRA item code and tax category, stock movements are recorded, and M-Pesa payments reconcile automatically. Since 1 January 2026 KRA checks income tax returns against eTIMS data, so a till that cannot issue eTIMS invoices costs both the shop and its business customers money.

## Tax rules the POS must handle

The POS has to cover seven provisions. eTIMS invoicing applies to every business, not only VAT-registered ones, and the 2026 validation rules turned it from paperwork into a condition for customers claiming expenses.

| Provision | Rule as of Dec 2026 | What the POS must do |
| --- | --- | --- |
| eTIMS e-invoicing | Every sale must be invoiced through a KRA eTIMS channel. A valid receipt shows the seller PIN, a QR code and the total ([People Daily](https://peopledaily.digital/business/kra-outlines-three-features-of-a-valid-etims-receipt)). An M-Pesa SMS is not an invoice. | Sign each sale through OSCU or VSCU, print the QR code and CU invoice number, store the signed data. |
| Income and expense validation | Since 1 Jan 2026 KRA matches income tax returns to eTIMS, withholding and customs data. Expenses without an eTIMS invoice are disallowed ([KPMG](https://kpmg.com/ke/en/insights/2026/01/eTIMS-and-the-shift-to-data-driven-income-and-expense-validation.html)). | Capture the buyer's PIN when given, so business buyers can claim the purchase. Record supplier purchases against their eTIMS invoices. |
| VAT | 16% standard, 8% on fuel, 0% zero-rated, exempt. Registration at KES 5M taxable supplies in 12 months ([PwC](https://taxsummaries.pwc.com/kenya/corporate/other-taxes)). Finance Act 2026: VAT may be shown only on taxable supplies; input VAT on stock that becomes exempt must be repaid ([EY](https://www.ey.com/en_gl/technical/tax-alerts/kenya-enacts-finance-act-2026)). | Map each item to eTIMS tax type A (exempt), B (16%), C (zero), D (non-VAT) or E (8%). Allow re-classification when the law changes and report stock affected. |
| Turnover tax | 1.5% of gross sales for turnover between KES 1M and 25M, no expenses claimed ([TechBullion](https://techbullion.com/kra-etims-at-the-till-what-a-kenyan-duka-chemist-or-mini-mart-must-do-in-2026/)). | Monthly gross-sales report ready for the TOT return. Non-VAT shops still issue eTIMS invoices (tax type D). |
| Excise | Charged upstream on goods such as sugary juices (KES 20/litre from 1 Jul 2026), tobacco, alcohol and imported sugar. Bottled water dropped from excise ([EY](https://www.ey.com/en_gl/technical/tax-alerts/kenya-enacts-finance-act-2026)). | Keep excise-inclusive cost and price history per item; retailers rarely charge excise themselves. |
| Withholding | Finance Act 2026 brings merchant and card fees under WHT as management fees, and payment-network fees as royalties ([EY](https://www.ey.com/en_gl/technical/tax-alerts/kenya-enacts-finance-act-2026)). | Record payment-provider fees separately so the merchant's accountant can handle WHT. Support credit sales to government and large buyers who withhold VAT. |
| Penalties and outages | Failing to use the electronic tax invoice system: higher of 5% of tax due or KES 100,000 (companies) / KES 10,000 (individuals), after a KRA notice ([EY](https://www.ey.com/en_gl/technical/tax-alerts/kenya-enacts-finance-act-2026)). A system failure must be reported to KRA within 24 hours. | Queue invoices when offline, alert the owner when signing fails for long, and keep an audit log of every attempt. |

## How eTIMS integration works

A SaaS POS should integrate system-to-system. KRA offers two such channels, and the free manual tools (eTIMS Lite, USSD \*222#, the eTIMS Client app) exist for shops without software.

| Channel | How it runs | Offline | Fit for us |
| --- | --- | --- | --- |
| OSCU (Online Sales Control Unit) | Cloud API; each invoice is signed by KRA servers in real time | No; needs a connection per invoice | Best fit for a cloud SaaS with a local queue |
| VSCU (Virtual Sales Control Unit) | Local component at each site signs invoices and syncs in batches | Yes | For shops with poor connectivity; adds a component to deploy and support |

The sale-to-receipt flow on OSCU ([Code With Karani](https://www.codewithkarani.com/blog/kra-etims-oscu-api-integration-guide)):

1. Initialise each branch and device once (`selectInitOsdcInfo`) to get a `cmcKey` tied to a stable device serial.
2. Download code lists and item classification codes (`selectCodeList`, `selectItemClsList`) and cache them.
3. Register every product before it is sold (`saveItem`) with its classification code, unit, packaging and tax type.
4. At checkout, write the invoice plus a gapless per-branch invoice number to an outbox in the same database transaction. Never block the cashier on KRA.
5. A worker sends the invoice (`saveTrnsSalesOsdc`) and stores the returned receipt number, internal data, receipt signature and timestamp.
6. Print or send the receipt with the QR code built from the PIN, branch and signature. Customers verify it by scanning or with the iTax invoice checker.
7. Returns are credit notes (`rcptTyCd = R`) that quote the original invoice number. Signed invoices can never be cancelled.
8. Purchases and stock movements go through `insertTrnsPurchase`, `insertStockIO` and `saveStockMaster`.

Rules that trip integrators: line totals must tie exactly (round each line to 2 decimals before summing), wrong item codes are rejected without saying which field, and result codes are strings (`"000"` is success). To sell to other businesses we must become an approved third-party integrator; KRA's list had 53 firms as of 26 January 2026 ([KRA list](https://www.kra.go.ke/images/publications/List-of-Approved-eTIMS-3rd-party-integrators-as-at-26th-January-2026.pdf)), and the process is on the [How to onboard on eTIMS](https://www.kra.go.ke/business/etims-electronic-tax-invoice-management-system/learn-about-etims/how-to-onboard-on-etims) page. A sandbox exists at `etims-api-sbx.kra.go.ke`.

**Who applies for what.** TECLER applies once to KRA to be a certified third-party integrator. Each client shop signs up for eTIMS under its own KRA PIN, chooses OSCU and names TECLER as its integrator; TECLER then initialises that shop's till with KRA.

## Beyond tax: what retailers expect

Tax compliance is the entry ticket; shops choose a POS on payments, reliability and price.

- **M-Pesa built in.** STK push from the till plus automatic matching of Buy Goods and Paybill payments to invoices, through Safaricom's Daraja API. Direct Daraja keeps the merchant on Safaricom's tariff (about 0.55% on a till); aggregators such as Pesapal add cards and Airtel Money for roughly 1 to 3% more ([PaybillKE](https://paybillke.com/guides/mpesa-pos-integration-kenya-2026)).
- **Works offline.** Power and internet drop; the till must keep selling, queue eTIMS invoices and sync later. This is why the outbox design matters.
- **Cheap hardware.** Android phones and tablets, Bluetooth 58mm thermal printers and barcode scanners. Typical POS hardware costs KES 15,000 to 60,000.
- **Stock control.** Receiving against supplier invoices, transfers between branches, returns, adjustments and stock takes, all tied to eTIMS item codes.
- **Credit and customer accounts.** Kenyan shops sell on credit to known customers; a debtor ledger with SMS reminders is expected.
- **Multi-branch and roles.** Owner sees all branches on the phone; cashiers can't void or discount without a PIN.
- **Data protection.** As a SaaS holding shoppers' names, phone numbers and PINs, we are a data processor under Kenya's Data Protection Act 2019 and should register with the [ODPC](https://www.odpc.go.ke/wp-content/uploads/2024/02/ODPC-Guidance-Note-on-Registration-of-Data-Controllers-and-Data-Processors.pdf), sign processing agreements with merchants, and secure the eTIMS `cmcKey` like a password.

## What existing Kenyan POS products offer

The market is crowded on M-Pesa and offline support but thin on proven eTIMS integration; most published comparisons don't confirm eTIMS for the big names. Cloud POS typically costs KES 1,500 to 5,000 per till per month, with enterprise tiers above KES 15,000 ([PaybillKE](https://paybillke.com/guides/mpesa-pos-integration-kenya-2026)).

| Product | Pricing | eTIMS | Notable |
| --- | --- | --- | --- |
| Veira | 1.5% of monthly revenue, no subscription | Claims eTIMS compliance | Offline-first, free hardware, bulk SMS |
| Uzapoint | Low-cost SaaS, free onboarding | Not confirmed | ERP-style, financing partners |
| SimbaPOS | Quote, hardware bundles | Not confirmed | Restaurants, multi-store |
| PawaPOS | Tiered | Not confirmed | Android-first, offline sync |
| Pesapal Sabi | Pesapal payment fees | Not confirmed | M-Pesa and cards on one terminal |
| iOSoft | KES 50,000 to 200,000+ bundle | Not confirmed | Enterprise, loyalty |

The comparison data comes from a [Veira-authored article](https://dev.to/veira_59608bdb2de0135bea1/the-best-pos-system-comparison-for-kenya-smes-in-2026-4b1b), so treat it as a starting list and check each vendor directly.

## What is changing next

Four KRA moves will shape the product over the next year; none has a firm date yet.

| Change | Status | Impact on the POS |
| --- | --- | --- |
| Stock records in eTIMS | KRA notice (Sep 2026) requires accurate records of goods purchased, sold, transferred, returned, adjusted or disposed of, matched to eTIMS invoices. Consultations started Sep 2026; no deadline set ([KRA](https://www.kra.go.ke/business/etims-electronic-tax-invoice-management-system/learn-about-etims/stock-management-functionality-for-electronic-invoicing)). | Build full stock movements on the eTIMS stock endpoints from day one. |
| M-Pesa issuing eTIMS invoices for micro traders | KRA and Safaricom in talks as of Oct 2026 ([Business Daily](https://www.businessdailyafrica.com/bd/economy/kra-eyes-m-pesa-invoices-for-small-and-micro-traders-5650014)). | Could make basic compliance free for the smallest dukas; our value must be stock, credit and reporting. |
| Real-time link to payment providers and pre-filled returns | Announced May 2026, no launch date ([The Star](https://www.the-star.co.ke/news/2026-05-06-kra-to-link-real-time-tax-systems-to-m-pesa)). Finance Act 2026 lets KRA issue pre-filled returns. | Payments and invoices must reconcile exactly, or the shop's pre-filled return will be wrong. |
| VAT for all businesses regardless of turnover | KRA proposal reported May 2026; not law ([The Star](https://www.the-star.co.ke/news/2026-05-06-kra-to-link-real-time-tax-systems-to-m-pesa)). | Tax types must be switchable per shop without re-registering items. |

## Recommendations for our product

Build an offline-capable, eTIMS-first cloud POS on OSCU, with M-Pesa reconciliation and stock as the core, and compete on price per till rather than a revenue share.

1. Apply to become a KRA-approved eTIMS third-party integrator early; it gates selling to anyone and takes weeks.
2. Integrate OSCU first, with a local outbox queue on each till so sales never stop. Add VSCU later only if rural customers need fully offline signing.
3. Make the product catalogue eTIMS-native: every item has a KRA classification code, unit, packaging and tax type, synced automatically when added.
4. Implement sales, credit notes, purchases and all stock movements against eTIMS from launch, ahead of the stock-tracking rule.
5. Integrate M-Pesa directly through Daraja (STK push and C2B confirmation), with cards and Airtel Money via an aggregator as an option.
6. Ship tax reports the owner's accountant needs: VAT by tax type, TOT gross sales, purchases with supplier eTIMS references, and payment-provider fees for WHT.
7. Target Android devices and Bluetooth printers to keep a shop's start-up cost low.
8. Register with the ODPC as a data processor before taking paying customers.

## Sources

- [KRA: Stock management functionality for electronic invoicing](https://www.kra.go.ke/business/etims-electronic-tax-invoice-management-system/learn-about-etims/stock-management-functionality-for-electronic-invoicing)
- [KRA: Approved eTIMS third-party integrators, 26 Jan 2026](https://www.kra.go.ke/images/publications/List-of-Approved-eTIMS-3rd-party-integrators-as-at-26th-January-2026.pdf)
- [KRA: How to onboard on eTIMS](https://www.kra.go.ke/business/etims-electronic-tax-invoice-management-system/learn-about-etims/how-to-onboard-on-etims)
- [KRA: How to be certified as an eTIMS third-party integrator](https://www.kra.go.ke/component/kra_faq/?start=560)
- [KRA: OSCU/VSCU step-by-step sign-up guide](https://www.kra.go.ke/images/publications/OSCU_VSCU_Step-by-Step_Guide-on-how-to-sign-up.pdf)
- [EY: Kenya enacts Finance Act, 2026](https://www.ey.com/en_gl/technical/tax-alerts/kenya-enacts-finance-act-2026)
- [KPMG: eTIMS and data-driven income and expense validation](https://kpmg.com/ke/en/insights/2026/01/eTIMS-and-the-shift-to-data-driven-income-and-expense-validation.html)
- [PwC tax summaries: Kenya other taxes](https://taxsummaries.pwc.com/kenya/corporate/other-taxes)
- [Code With Karani: KRA eTIMS OSCU integration guide](https://www.codewithkarani.com/blog/kra-etims-oscu-api-integration-guide)
- [Code Forge JT: eTIMS integration channels](https://codeforgejt.com/blogs/etims/integration-channels/)
- [TechBullion: eTIMS at the till in 2026](https://techbullion.com/kra-etims-at-the-till-what-a-kenyan-duka-chemist-or-mini-mart-must-do-in-2026/) (written by a POS vendor)
- [People Daily: Three features of a valid eTIMS receipt](https://peopledaily.digital/business/kra-outlines-three-features-of-a-valid-etims-receipt)
- [Business Daily: KRA eyes M-Pesa invoices for micro traders](https://www.businessdailyafrica.com/bd/economy/kra-eyes-m-pesa-invoices-for-small-and-micro-traders-5650014)
- [The Star: KRA to link real-time tax systems to M-Pesa](https://www.the-star.co.ke/news/2026-05-06-kra-to-link-real-time-tax-systems-to-m-pesa)
- [PaybillKE: M-Pesa POS integration in Kenya 2026](https://paybillke.com/guides/mpesa-pos-integration-kenya-2026)
- [Veira: POS comparison for Kenyan SMEs 2026](https://dev.to/veira_59608bdb2de0135bea1/the-best-pos-system-comparison-for-kenya-smes-in-2026-4b1b) (vendor-written)
- [ODPC: Registration of data controllers and processors](https://www.odpc.go.ke/wp-content/uploads/2024/02/ODPC-Guidance-Note-on-Registration-of-Data-Controllers-and-Data-Processors.pdf)

Tax figures come from adviser summaries and press reports; confirm with a Kenyan tax adviser before relying on them.
