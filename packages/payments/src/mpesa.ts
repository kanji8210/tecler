import { registerGateway, type GatewayConfig } from "./registry";
import type { PaymentGateway } from "./types";

/** M-Pesa Daraja adapter (stub). Implement STK push and C2B confirmation next. */
export function mpesaDaraja(cfg: GatewayConfig): PaymentGateway {
  const { shortcode } = cfg.credentials;
  return {
    id: "mpesa-daraja",
    label: `M-Pesa (${shortcode ?? "not set"})`,
    async charge() {
      throw new Error("M-Pesa STK push not implemented yet");
    },
    async status() {
      return "pending";
    },
    parseCallback() {
      return null;
    },
  };
}

registerGateway("mpesa-daraja", mpesaDaraja);
