CREATE TABLE "core"."customer_payment_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"payment_id" uuid NOT NULL,
	"sale_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "core"."customer_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"number" text NOT NULL,
	"received_on" date NOT NULL,
	"method" text NOT NULL,
	"reference" text,
	"amount" numeric(14, 2) NOT NULL,
	"status" text DEFAULT 'posted' NOT NULL,
	"note" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core"."customers" ADD COLUMN "payment_terms_days" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "pos"."sales" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "pos"."sales" ADD COLUMN "due_date" date;--> statement-breakpoint
ALTER TABLE "pos"."sales" ADD COLUMN "on_account" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "pos"."sales" ADD COLUMN "paid_on_account" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "core"."customer_payment_allocations" ADD CONSTRAINT "customer_payment_allocations_payment_id_customer_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "core"."customer_payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."customer_payments" ADD CONSTRAINT "customer_payments_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."customer_payments" ADD CONSTRAINT "customer_payments_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "core"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cpay_alloc_payment_idx" ON "core"."customer_payment_allocations" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "cpay_alloc_sale_idx" ON "core"."customer_payment_allocations" USING btree ("sale_id");--> statement-breakpoint
CREATE INDEX "cpay_org_received_idx" ON "core"."customer_payments" USING btree ("org_id","received_on");--> statement-breakpoint
CREATE UNIQUE INDEX "cpay_org_number_uq" ON "core"."customer_payments" USING btree ("org_id","number");--> statement-breakpoint
ALTER TABLE "pos"."sales" ADD CONSTRAINT "sales_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "core"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sales_customer_due_idx" ON "pos"."sales" USING btree ("customer_id","due_date");