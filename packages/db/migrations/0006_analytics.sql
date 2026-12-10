CREATE TABLE "inventory"."demand_forecasts" (
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"model" text NOT NULL,
	"demand_class" text NOT NULL,
	"daily" jsonb NOT NULL,
	"mae" double precision NOT NULL,
	"rmse" double precision NOT NULL,
	"relative_mae" double precision,
	"history_days" integer NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "demand_forecasts_org_id_branch_id_product_id_pk" PRIMARY KEY("org_id","branch_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "inventory"."reorder_rules" (
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"min_qty" numeric(14, 3),
	"max_qty" numeric(14, 3),
	"lead_time_days" integer DEFAULT 3 NOT NULL,
	"cover_days" integer DEFAULT 14 NOT NULL,
	"supplier" text,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reorder_rules_org_id_branch_id_product_id_pk" PRIMARY KEY("org_id","branch_id","product_id")
);
--> statement-breakpoint
ALTER TABLE "inventory"."demand_forecasts" ADD CONSTRAINT "demand_forecasts_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."demand_forecasts" ADD CONSTRAINT "demand_forecasts_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "inventory"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."reorder_rules" ADD CONSTRAINT "reorder_rules_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory"."reorder_rules" ADD CONSTRAINT "reorder_rules_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "inventory"."products"("id") ON DELETE cascade ON UPDATE no action;