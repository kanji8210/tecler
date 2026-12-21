import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins";
import { account, branches, getDb, invitation, member, orgSettings, organization as orgTable, session, user, verification, withTenant } from "@tecler/db";
import { seedShop } from "@tecler/module-settings/server";
import { resetPasswordEmail, sendEmail, verifyEmail } from "./email";
import { ac, roles } from "./permissions";

function createAuth() {
  const db = getDb();
  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification, organization: orgTable, member, invitation },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      // Forgot password. Other sessions stay signed in on purpose: an offline till
      // signed out by a reset elsewhere couldn't sign back in until it's online.
      sendResetPassword: ({ user: u, url }) => sendEmail(resetPasswordEmail(u.email, u.name, url)),
      resetPasswordTokenExpiresIn: 60 * 60,
    },
    // Owners confirm their email after sign-up. It doesn't block them: they set up
    // the shop straight away and the dashboard reminds them until it's done.
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24 * 3,
      sendVerificationEmail: ({ user: u, url }) => sendEmail(verifyEmail(u.email, u.name, url)),
    },
    // Tills can be offline for days. Sessions last 30 days and renew whenever the
    // till syncs (at most once a day), so a till in daily use never gets signed out.
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    user: { additionalFields: { phone: { type: "string", required: false } } },
    plugins: [
      organization({
        ac,
        roles,
        creatorRole: "owner",
        organizationHooks: {
          // Every new shop gets settings, a head-office branch, default departments
          // and the creator's owner profile.
          afterCreateOrganization: async ({ organization: org, user: creator }) => {
            await withTenant(db, org.id, async (tx) => {
              await tx.insert(orgSettings).values({ orgId: org.id }).onConflictDoNothing();
              await tx.insert(branches).values({ orgId: org.id, name: "Main branch", etimsBranchId: "00" });
              await seedShop(tx, org.id, creator.id);
            });
          },
        },
      }),
      nextCookies(),
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;
let instance: Auth | undefined;

/** Created on first use, so the app builds and runs (offline till) without a database. */
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}
