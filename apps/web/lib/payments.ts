import "server-only";

/** Public base URL for provider callbacks. Set PUBLIC_APP_URL on Vercel to your https domain. */
export function publicBaseUrl(req: Request): string {
  const fromEnv = process.env.PUBLIC_APP_URL || process.env.BETTER_AUTH_URL;
  return (fromEnv || new URL(req.url).origin).replace(/\/$/, "");
}
