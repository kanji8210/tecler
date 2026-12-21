CREATE TABLE "pos"."shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"cashier_id" text NOT NULL,
	"device_id" text,
	"number" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"opening_float" numeric(14, 2) DEFAULT '0' NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by" text,
	"sales_count" integer,
	"refunds_count" integer,
	"sales_total" numeric(14, 2),
	"refunds_total" numeric(14, 2),
	"by_method" jsonb,
	"expected_cash" numeric(14, 2),
	"counted_cash" numeric(14, 2),
	"cash_variance" numeric(14, 2),
	"note" text
);
--> statement-breakpoint
ALTER TABLE "pos"."shifts" ADD CONSTRAINT "shifts_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shifts_org_opened_idx" ON "pos"."shifts" USING btree ("org_id","opened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "shifts_org_number_uq" ON "pos"."shifts" USING btree ("org_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "shifts_one_open_uq" ON "pos"."shifts" USING btree ("org_id","cashier_id","branch_id") WHERE status = 'open';