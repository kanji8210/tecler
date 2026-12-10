import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Key for gateway secrets: TECLER_SECRETS_KEY (32 bytes, base64) if set,
 * otherwise derived from BETTER_AUTH_SECRET. Changing it makes stored keys unreadable.
 */
export function secretsKey(): Buffer {
  const explicit = process.env.TECLER_SECRETS_KEY;
  if (explicit) {
    const k = Buffer.from(explicit, "base64");
    if (k.length !== 32) throw new Error("TECLER_SECRETS_KEY must be 32 bytes, base64-encoded");
    return k;
  }
  const fallback = process.env.BETTER_AUTH_SECRET;
  if (!fallback) throw new Error("Set TECLER_SECRETS_KEY or BETTER_AUTH_SECRET to store integration keys");
  return createHash("sha256").update(`tecler-secrets:${fallback}`).digest();
}

export function encryptJson(value: Record<string, string>, key = secretsKey()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(".");
}

export function decryptJson(payload: string, key = secretsKey()): Record<string, string> {
  const [v, iv, tag, data] = payload.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Unknown secrets format");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8"));
}

/** Show the last 4 characters only, e.g. "••••1a2b". */
export function mask(value: string | undefined): string {
  if (!value) return "";
  return `••••${value.slice(-4)}`;
}
