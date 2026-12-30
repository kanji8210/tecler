# Payments at the till

The cashier taps **Charge**, then picks how the customer pays:

- **M-Pesa**, **Card** or **Pesapal**: always the full total. There is no amount to type.
- **Cash**: the total or more. The till shows the change, and won't complete the sale while the cash is short.
- **Mixed**: any combination of the methods. The cashier types an amount, picks its method and adds it. The till then offers the next method with the rest already filled in, and the last part completes the sale in the same tap. The till lists each method with its amount, including the one being typed, then the total of the payments, the sale total and what is left. Only cash can go over what is still due, and the extra is given back as change.

How each method works:

| Method | How it works | Needs |
| --- | --- | --- |
| Cash | Type the cash received (or tap a quick amount). Only the amount kept counts as paid, not the change. | Nothing, works offline |
| M-Pesa prompt | Enter the customer's phone; an STK push asks them for their PIN. The till polls until Safaricom confirms and stores the receipt. | Daraja connected in Settings > Integrations, internet |
| M-Pesa code | The customer pays to the till number and the cashier types the 10-character code from the SMS. | Nothing, works offline |
| Card | Charge on the shop's own card machine, then record the approval code (and the amount, in a mixed payment). | A card machine |
| Pesapal | Opens Pesapal's payment page in the till; the customer pays by card, M-Pesa or Airtel Money. | Pesapal connected in Settings > Integrations, internet |

Prompt payments (M-Pesa prompt and Pesapal) can't go over what is still due, can be cancelled, and are saved in `pos.payment_requests` with the provider's reference. When the sale syncs, each request is linked to the sale. If a request was not confirmed, the sale still saves and a warning is logged for the supervisor.

The customer's number and **Send prompt** always show under M-Pesa, alone or in a mixed payment. They are greyed out, with the reason, until the till is signed in and online and the shop's M-Pesa is connected.

Once a prompt or Pesapal payment is confirmed, or an M-Pesa code or card payment is on a mixed sale, closing the payment window warns the cashier that the customer has already paid. Cancelling a prompt the customer has just paid keeps the payment.

## Setup

- Set `PUBLIC_APP_URL` to the public https address of the app. Safaricom and Pesapal send their confirmations there:
  - `/api/payments/mpesa/callback/{org}/{request}?t=…`
  - `/api/payments/pesapal/ipn/{org}?t=…` (registered automatically on the first Pesapal payment)
- Callback links carry a signed token, so nobody can mark a payment as paid by guessing a URL. Pesapal confirmations are always double-checked with Pesapal's status API.
- Daraja Buy Goods: the business short code is the store number and the till number is the receiving party.
