CREATE TABLE "core"."backups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"path" text,
	"bytes" integer,
	"rows" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "backup_plan" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "core"."backups" ADD CONSTRAINT "backups_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "backups_org_created_idx" ON "core"."backups" USING btree ("org_id","created_at");--> statement-breakpoint
-- Shop isolation, same policy as 0001.
ALTER TABLE "core"."backups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core"."backups" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "core"."backups" USING (org_id = core.current_org_id()) WITH CHECK (org_id = core.current_org_id());--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tecler_app') AND current_user <> 'tecler_app' THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "core"."backups" TO tecler_app;
  END IF;
END $$;
