CREATE TABLE "pos"."payment_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"method" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"phone" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"provider_ref" text,
	"receipt" text,
	"message" text,
	"redirect_url" text,
	"sale_id" uuid,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pos"."payment_requests" ADD CONSTRAINT "payment_requests_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_requests_ref_idx" ON "pos"."payment_requests" USING btree ("provider_ref");--> statement-breakpoint
CREATE INDEX "payment_requests_org_created_idx" ON "pos"."payment_requests" USING btree ("org_id","created_at");