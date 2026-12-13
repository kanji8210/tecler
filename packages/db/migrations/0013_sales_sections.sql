CREATE TABLE "inventory"."sections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inventory"."products" ADD COLUMN "section_id" uuid;--> statement-breakpoint
ALTER TABLE "pos"."sale_lines" ADD COLUMN "section_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "sections_org_name_uq" ON "inventory"."sections" USING btree ("org_id","name");--> statement-breakpoint
ALTER TABLE "inventory"."products" ADD CONSTRAINT "products_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "inventory"."sections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos"."sale_lines" ADD CONSTRAINT "sale_lines_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "inventory"."sections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sales_org_cashier_sold_idx" ON "pos"."sales" USING btree ("org_id","cashier_id","sold_at");