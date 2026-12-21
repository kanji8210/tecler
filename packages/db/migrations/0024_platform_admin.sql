CREATE TABLE "core"."platform_audit" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"admin_user_id" text,
	"admin_email" text NOT NULL,
	"action" text NOT NULL,
	"org_id" text,
	"target_user_id" text,
	"data" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "suspended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "suspended_reason" text;--> statement-breakpoint
CREATE INDEX "platform_audit_at_idx" ON "core"."platform_audit" USING btree ("at");--> statement-breakpoint
CREATE INDEX "platform_audit_org_idx" ON "core"."platform_audit" USING btree ("org_id","at");--> statement-breakpoint
-- The platform admins' log is not shop data. Inside a shop transaction (app.org_id set, see
-- withTenant) it shows no rows; the admin pages read it outside one.
ALTER TABLE "core"."platform_audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core"."platform_audit" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "platform_audit_outside_shops" ON "core"."platform_audit"
  USING (coalesce(current_setting('app.org_id', true), '') = '')
  WITH CHECK (coalesce(current_setting('app.org_id', true), '') = '');
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tecler_app') AND current_user <> 'tecler_app' THEN
    GRANT SELECT, INSERT ON "core"."platform_audit" TO tecler_app;
    GRANT USAGE, SELECT ON SEQUENCE "core"."platform_audit_id_seq" TO tecler_app;
  END IF;
END $$;
