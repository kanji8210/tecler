CREATE TABLE "inventory"."supplier_bills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"number" text NOT NULL,
	"supplier_invoice_no" text NOT NULL,
	"invoice_date" date NOT NULL,
	"due_date" date NOT NULL,
	"total" numeric(14, 2) NOT NULL,
	"vat_amount" numeric(14, 2),
	"paid_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"note" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory"."supplier_payment_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"payment_id" uuid NOT NULL,
	"bill_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory"."supplier_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"supplier_id" uuid NOT NULL,
	"number" text NOT NULL,
	"paid_on" date NOT NULL,
	"method" text NOT NULL,
	"reference" text,
	"amount" numeric(14, 2) NOT NULL,
	"status" text DEFAULT 'posted' NOT NULL,
	"note" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inventory"."goods_receipts" ADD COLUMN "bill_id" uuid;--> statement-breakpoint
ALTER TABLE "inventory"."supplier_returns" ADD COLUMN "settled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inventory"."supplier_bills" ADD CONSTRAINT "supplier_bills_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."supplier_bills" ADD CONSTRAINT "supplier_bills_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "inventory"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_payment_id_supplier_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "inventory"."supplier_payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_bill_id_supplier_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "inventory"."supplier_bills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."supplier_payments" ADD CONSTRAINT "supplier_payments_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "inventory"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bills_org_due_idx" ON "inventory"."supplier_bills" USING btree ("org_id","due_date");--> statement-breakpoint
CREATE UNIQUE INDEX "bills_org_number_uq" ON "inventory"."supplier_bills" USING btree ("org_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "bills_supplier_invoice_uq" ON "inventory"."supplier_bills" USING btree ("org_id","supplier_id","supplier_invoice_no") WHERE status <> 'void';--> statement-breakpoint
CREATE INDEX "spay_alloc_payment_idx" ON "inventory"."supplier_payment_allocations" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "spay_alloc_bill_idx" ON "inventory"."supplier_payment_allocations" USING btree ("bill_id");--> statement-breakpoint
CREATE INDEX "spay_org_paid_idx" ON "inventory"."supplier_payments" USING btree ("org_id","paid_on");--> statement-breakpoint
CREATE UNIQUE INDEX "spay_org_number_uq" ON "inventory"."supplier_payments" USING btree ("org_id","number");--> statement-breakpoint
ALTER TABLE "inventory"."goods_receipts" ADD CONSTRAINT "goods_receipts_bill_id_supplier_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "inventory"."supplier_bills"("id") ON DELETE no action ON UPDATE no action;