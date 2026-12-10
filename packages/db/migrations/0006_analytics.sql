CREATE SCHEMA "analytics";
--> statement-breakpoint
CREATE TABLE "analytics"."forecast" (
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"day" date NOT NULL,
	"low" numeric(14, 3) NOT NULL,
	"mid" numeric(14, 3) NOT NULL,
	"high" numeric(14, 3) NOT NULL,
	"model" text NOT NULL,
	"error" numeric(14, 3),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "forecast_org_id_branch_id_product_id_day_pk" PRIMARY KEY("org_id","branch_id","product_id","day")
);
--> statement-breakpoint
CREATE TABLE "analytics"."product_day" (
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"day" date NOT NULL,
	"units" numeric(14, 3) NOT NULL,
	"revenue" numeric(14, 2) NOT NULL,
	"cost" numeric(14, 2),
	"receipts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "product_day_org_id_branch_id_product_id_day_pk" PRIMARY KEY("org_id","branch_id","product_id","day")
);
--> statement-breakpoint
CREATE TABLE "analytics"."reorder_rules" (
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"min_qty" numeric(14, 3),
	"max_qty" numeric(14, 3),
	"lead_time_days" integer DEFAULT 7 NOT NULL,
	"supplier" text,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reorder_rules_org_id_branch_id_product_id_pk" PRIMARY KEY("org_id","branch_id","product_id")
);
--> statement-breakpoint
ALTER TABLE "analytics"."forecast" ADD CONSTRAINT "forecast_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics"."forecast" ADD CONSTRAINT "forecast_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "inventory"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics"."product_day" ADD CONSTRAINT "product_day_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics"."product_day" ADD CONSTRAINT "product_day_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "inventory"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics"."reorder_rules" ADD CONSTRAINT "reorder_rules_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics"."reorder_rules" ADD CONSTRAINT "reorder_rules_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "inventory"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_day_org_day_idx" ON "analytics"."product_day" USING btree ("org_id","day");