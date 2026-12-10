import type { PaymentGateway } from "./types";

export interface GatewayConfig {
  gatewayId: string;
  credentials: Record<string, string>; // stored encrypted per merchant
}

const registry = new Map<string, (cfg: GatewayConfig) => PaymentGateway>();

export function registerGateway(id: string, factory: (cfg: GatewayConfig) => PaymentGateway) {
  registry.set(id, factory);
}

export function createGateway(cfg: GatewayConfig): PaymentGateway {
  const factory = registry.get(cfg.gatewayId);
  if (!factory) throw new Error(`Unknown gateway: ${cfg.gatewayId}`);
  return factory(cfg);
}

