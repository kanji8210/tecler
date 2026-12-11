# Payments at the till

One sale can be paid with any mix of methods. The cashier taps **Charge**, then adds payments until nothing is due:

| Method | How it works | Needs |
| --- | --- | --- |
| Cash | Type the cash received (or tap a quick amount). Change is worked out and only the amount kept counts as paid. | Nothing, works offline |
| M-Pesa prompt | Enter the customer's phone; an STK push asks them for their PIN. The till polls until Safaricom confirms and stores the receipt. | Daraja connected in Settings > Integrations, internet |
| M-Pesa code | The customer pays to the till number and the cashier types the 10-character code from the SMS. | Nothing, works offline |
| Card | Charge on the shop's own card machine, then record the amount and approval code. | A card machine |
| Pesapal | Opens Pesapal's payment page in the till; the customer pays by card, M-Pesa or Airtel Money. | Pesapal connected in Settings > Integrations, internet |

Prompt payments (M-Pesa prompt and Pesapal) can't go over what is still due, can be cancelled, and are saved in `pos.payment_requests` with the provider's reference. When the sale syncs, each request is linked to the sale. If a request was not confirmed, the sale still saves and a warning is logged for the supervisor.

## Setup

- Set `PUBLIC_APP_URL` to the public https address of the app. Safaricom and Pesapal send their confirmations there:
  - `/api/payments/mpesa/callback/{org}/{request}?t=…`
  - `/api/payments/pesapal/ipn/{org}?t=…` (registered automatically on the first Pesapal payment)
- Callback links carry a signed token, so nobody can mark a payment as paid by guessing a URL. Pesapal confirmations are always double-checked with Pesapal's status API.
- Daraja Buy Goods: the business short code is the store number and the till number is the receiving party.
