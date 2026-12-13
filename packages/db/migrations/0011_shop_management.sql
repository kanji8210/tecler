CREATE TYPE "inventory"."adjustment_reason" AS ENUM('spoilage', 'breakage', 'expired', 'theft', 'damaged', 'own_use', 'found', 'count_correction');--> statement-breakpoint
CREATE TYPE "inventory"."po_status" AS ENUM('draft', 'sent', 'partly_received', 'received', 'cancelled');--> statement-breakpoint
ALTER TYPE "inventory"."movement_kind" ADD VALUE 'supplier_return';--> statement-breakpoint
CREATE TABLE "core"."customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"email" text,
	"kra_pin" text,
	"address" text,
	"credit_limit" numeric(14, 2),
	"active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "core"."document_counters" (
	"org_id" text NOT NULL,
	"doc_type" text NOT NULL,
	"next_no" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "document_counters_org_id_doc_type_pk" PRIMARY KEY("org_id","doc_type")
);
--> statement-breakpoint
CREATE TABLE "core"."staff_charges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"user_id" text NOT NULL,
	"branch_id" uuid,
	"adjustment_id" uuid,
	"amount" numeric(14, 2) NOT NULL,
	"reason" text NOT NULL,
	"staff_response" text,
	"status" text DEFAULT 'open' NOT NULL,
	"settled_by" text,
	"settled_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory"."goods_receipt_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"receipt_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"unit_cost" numeric(14, 2) NOT NULL,
	"batch_no" text,
	"expires_on" text
);
--> statement-breakpoint
CREATE TABLE "inventory"."goods_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"po_id" uuid,
	"number" text NOT NULL,
	"supplier_invoice_no" text,
	"delivery_note_no" text,
	"total" numeric(14, 2) NOT NULL,
	"note" text,
	"received_by" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory"."purchase_order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"po_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"unit_cost" numeric(14, 2) NOT NULL,
	"received_qty" numeric(14, 3) DEFAULT '0' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory"."purchase_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"number" text NOT NULL,
	"status" "inventory"."po_status" DEFAULT 'draft' NOT NULL,
	"expected_at" timestamp with time zone,
	"note" text,
	"total" numeric(14, 2) NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory"."stock_adjustment_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"adjustment_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"unit_cost" numeric(14, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory"."stock_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"number" text NOT NULL,
	"reason" "inventory"."adjustment_reason" NOT NULL,
	"note" text,
	"total_cost" numeric(14, 2) NOT NULL,
	"responsible_user_id" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory"."supplier_return_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"return_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"quantity" numeric(14, 3) NOT NULL,
	"unit_cost" numeric(14, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory"."supplier_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"receipt_id" uuid,
	"number" text NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'awaiting_credit' NOT NULL,
	"supplier_credit_ref" text,
	"total" numeric(14, 2) NOT NULL,
	"note" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory"."suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"contact_name" text,
	"phone" text,
	"email" text,
	"kra_pin" text,
	"address" text,
	"payment_terms_days" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core"."org_settings" ADD COLUMN "legal_name" text;--> statement-breakpoint
ALTER TABLE "core"."org_settings" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "core"."org_settings" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "core"."org_settings" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "core"."org_settings" ADD COLUMN "receipt_footer" text;--> statement-breakpoint
ALTER TABLE "core"."customers" ADD CONSTRAINT "customers_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."staff_charges" ADD CONSTRAINT "staff_charges_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."staff_charges" ADD CONSTRAINT "staff_charges_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_receipt_id_goods_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "inventory"."goods_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "inventory"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."goods_receipts" ADD CONSTRAINT "goods_receipts_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."goods_receipts" ADD CONSTRAINT "goods_receipts_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "inventory"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."goods_receipts" ADD CONSTRAINT "goods_receipts_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "inventory"."purchase_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "inventory"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "inventory"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."purchase_orders" ADD CONSTRAINT "purchase_orders_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "inventory"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustment_lines" ADD CONSTRAINT "stock_adjustment_lines_adjustment_id_stock_adjustments_id_fk" FOREIGN KEY ("adjustment_id") REFERENCES "inventory"."stock_adjustments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustment_lines" ADD CONSTRAINT "stock_adjustment_lines_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "inventory"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustments" ADD CONSTRAINT "stock_adjustments_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."supplier_return_lines" ADD CONSTRAINT "supplier_return_lines_return_id_supplier_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "inventory"."supplier_returns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."supplier_return_lines" ADD CONSTRAINT "supplier_return_lines_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "inventory"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."supplier_returns" ADD CONSTRAINT "supplier_returns_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."supplier_returns" ADD CONSTRAINT "supplier_returns_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "inventory"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."supplier_returns" ADD CONSTRAINT "supplier_returns_receipt_id_goods_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "inventory"."goods_receipts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customers_org_idx" ON "core"."customers" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customers_org_phone_uq" ON "core"."customers" USING btree ("org_id","phone");--> statement-breakpoint
CREATE INDEX "staff_charges_org_user_idx" ON "core"."staff_charges" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "grn_lines_receipt_idx" ON "inventory"."goods_receipt_lines" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "grn_org_received_idx" ON "inventory"."goods_receipts" USING btree ("org_id","received_at");--> statement-breakpoint
CREATE UNIQUE INDEX "grn_org_number_uq" ON "inventory"."goods_receipts" USING btree ("org_id","number");--> statement-breakpoint
CREATE INDEX "po_lines_po_idx" ON "inventory"."purchase_order_lines" USING btree ("po_id");--> statement-breakpoint
CREATE INDEX "po_org_created_idx" ON "inventory"."purchase_orders" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "po_org_number_uq" ON "inventory"."purchase_orders" USING btree ("org_id","number");--> statement-breakpoint
CREATE INDEX "adj_lines_adj_idx" ON "inventory"."stock_adjustment_lines" USING btree ("adjustment_id");--> statement-breakpoint
CREATE INDEX "adj_org_created_idx" ON "inventory"."stock_adjustments" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "adj_org_number_uq" ON "inventory"."stock_adjustments" USING btree ("org_id","number");--> statement-breakpoint
CREATE INDEX "rts_lines_return_idx" ON "inventory"."supplier_return_lines" USING btree ("return_id");--> statement-breakpoint
CREATE INDEX "rts_org_created_idx" ON "inventory"."supplier_returns" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "rts_org_number_uq" ON "inventory"."supplier_returns" USING btree ("org_id","number");--> statement-breakpoint
CREATE INDEX "suppliers_org_idx" ON "inventory"."suppliers" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "suppliers_org_name_uq" ON "inventory"."suppliers" USING btree ("org_id","name");