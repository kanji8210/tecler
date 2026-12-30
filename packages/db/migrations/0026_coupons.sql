CREATE TABLE "core"."coupon_redemptions" (
	"org_id" text NOT NULL,
	"coupon_id" uuid NOT NULL,
	"redeemed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	CONSTRAINT "coupon_redemptions_org_id_coupon_id_pk" PRIMARY KEY("org_id","coupon_id")
);
--> statement-breakpoint
CREATE TABLE "core"."coupons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"percent_off" integer,
	"amount_off" integer,
	"months" integer,
	"expires_at" timestamp with time zone,
	"max_shops" integer,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coupons_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "core"."coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "core"."coupons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- TECLER's own data, like the platform log: inside a shop transaction (app.org_id set, see withTenant) it shows no rows.
ALTER TABLE "core"."coupons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core"."coupons" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "coupons_outside_shops" ON "core"."coupons"
  USING (coalesce(current_setting('app.org_id', true), '') = '')
  WITH CHECK (coalesce(current_setting('app.org_id', true), '') = '');--> statement-breakpoint
ALTER TABLE "core"."coupon_redemptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core"."coupon_redemptions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "coupon_redemptions_outside_shops" ON "core"."coupon_redemptions"
  USING (coalesce(current_setting('app.org_id', true), '') = '')
  WITH CHECK (coalesce(current_setting('app.org_id', true), '') = '');--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tecler_app') AND current_user <> 'tecler_app' THEN
    GRANT SELECT, INSERT, UPDATE ON "core"."coupons", "core"."coupon_redemptions" TO tecler_app;
  END IF;
END $$;
