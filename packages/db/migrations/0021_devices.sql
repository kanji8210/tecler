CREATE TABLE "core"."devices" (
	"org_id" text NOT NULL,
	"id" text NOT NULL,
	"name" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"platform" text,
	"installed" boolean DEFAULT false NOT NULL,
	"app_version" text,
	"registered_by" text,
	"registered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone,
	"last_seen_by" text,
	"last_sync_at" timestamp with time zone,
	"pending_sales" integer DEFAULT 0 NOT NULL,
	"failed_sales" integer DEFAULT 0 NOT NULL,
	"oldest_pending_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by" text,
	CONSTRAINT "devices_org_id_id_pk" PRIMARY KEY("org_id","id")
);
--> statement-breakpoint
ALTER TABLE "core"."devices" ADD CONSTRAINT "devices_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."devices" ADD CONSTRAINT "devices_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "devices_org_seen_idx" ON "core"."devices" USING btree ("org_id","last_seen_at");