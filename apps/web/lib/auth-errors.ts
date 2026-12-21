/**
 * Turns a sign-in or sign-up error into a sentence a shop owner can act on.
 * Better Auth's own messages ("Failed to create user") don't say what to do,
 * and a server fault should never look like the person's mistake.
 */
export interface AuthError {
  code?: string;
  message?: string;
  status?: number;
  statusText?: string;
}

const BY_CODE: Record<string, string> = {
  PASSWORD_TOO_SHORT: "That password is too short. Use at least 8 characters.",
  PASSWORD_TOO_LONG: "That password is too long. Use at most 128 characters.",
  INVALID_EMAIL: "That email address doesn't look right. Check it for typos.",
  USER_ALREADY_EXISTS: "There's already an account with this email. Sign in instead, or use “Forgot password?” if you can't remember it.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "There's already an account with this email. Sign in instead, or use “Forgot password?” if you can't remember it.",
  INVALID_EMAIL_OR_PASSWORD: "The email or password is wrong. Check both, or use “Forgot password?”.",
  INVALID_PASSWORD: "The password is wrong. Try again, or use “Forgot password?”.",
  USER_NOT_FOUND: "There's no account with this email. Check it, or create one.",
  CREDENTIAL_ACCOUNT_NOT_FOUND: "This account has no password yet. Use “Forgot password?” to set one.",
  EMAIL_NOT_VERIFIED: "Confirm your email first: open the link we sent you.",
  INVALID_TOKEN: "This link has expired or was already used. Ask for a new one.",
  TOKEN_EXPIRED: "This link has expired. Ask for a new one.",
  EMAIL_ALREADY_VERIFIED: "Your email is already confirmed.",
  SESSION_EXPIRED: "You were signed out. Sign in again.",
  INVALID_ORIGIN: "This page was opened from an address the server doesn't accept. Open the site from its usual address and try again.",
  MISSING_OR_NULL_ORIGIN: "This page was opened from an address the server doesn't accept. Open the site from its usual address and try again.",
  RESET_PASSWORD_DISABLED: "Password reset isn't switched on for this site yet. Ask TECLER support.",
  ORGANIZATION_ALREADY_EXISTS: "A shop with this name already exists. Add your area or street to the name.",
  YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS: "You've reached the number of shops one account can create.",
};

export function explainAuthError(error: AuthError | null | undefined, fallback = "Something went wrong. Try again."): string {
  if (!error) return fallback;
  if (error.code && BY_CODE[error.code]) return BY_CODE[error.code]!;
  const status = error.status ?? 0;
  if (status === 0) {
    return typeof navigator !== "undefined" && !navigator.onLine
      ? "You're offline. Connect to the internet and try again."
      : "Couldn't reach TECLER. Check your internet connection and try again.";
  }
  if (status === 429) return "Too many attempts. Wait a minute, then try again.";
  if (status >= 500) {
    // Not the person's fault: say so, and give a code support can look up.
    return `The server had a problem (error ${status}${error.code ? `, ${error.code}` : ""}). Nothing is wrong with what you typed. Try again in a minute; if it keeps happening, tell TECLER support.`;
  }
  // Anything else from the server, with its code so it can be looked up.
  const detail = error.message || error.statusText;
  return detail ? `${detail}${error.code ? ` (${error.code})` : ""}` : fallback;
}

/** Runs an auth client call, turning a dropped connection into an error the forms can show. */
export async function safeAuth<T extends { error: unknown }>(call: Promise<T>): Promise<T | { data: null; error: AuthError }> {
  try {
    return await call;
  } catch {
    return { data: null, error: { status: 0 } };
  }
}
