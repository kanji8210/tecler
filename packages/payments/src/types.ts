/**
 * Payment gateway adapters. Each merchant connects their OWN gateway account;
 * TECLER never holds merchant funds. Adding a provider = one new adapter.
 */
export type PaymentStatus = "pending" | "succeeded" | "failed" | "cancelled";

export interface ChargeRequest {
  saleId: string;
  amount: number;        // KES
  phone?: string;        // for STK push
  reference: string;     // shown on the customer's statement
}

export interface ChargeResult {
  providerRef: string;
  status: PaymentStatus;
}

export interface PaymentGateway {
  readonly id: string;           // "mpesa-daraja", "pesapal", ...
  readonly label: string;
  charge(req: ChargeRequest): Promise<ChargeResult>;
  status(providerRef: string): Promise<PaymentStatus>;
  refund?(providerRef: string, amount: number): Promise<ChargeResult>;
  /** Parse a provider webhook/callback into a status update. */
  parseCallback(body: unknown): { providerRef: string; status: PaymentStatus } | null;
}

