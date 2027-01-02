CREATE TABLE "pos"."delivery_note_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"note_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"name" text NOT NULL,
	"unit" text,
	"quantity" numeric(14, 3) NOT NULL,
	"accepted" numeric(14, 3)
);
--> statement-breakpoint
CREATE TABLE "pos"."delivery_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"sale_id" uuid NOT NULL,
	"number" text NOT NULL,
	"status" text DEFAULT 'preparing' NOT NULL,
	"deliver_to" text NOT NULL,
	"address" text NOT NULL,
	"phone" text,
	"deliver_on" date NOT NULL,
	"driver" text,
	"vehicle" text,
	"note" text,
	"sent_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"closed_by" text,
	"received_by_name" text,
	"outcome_note" text,
	"rest_closed" boolean DEFAULT false NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pos"."delivery_proofs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"note_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"image" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pos"."sales" ADD COLUMN "original_printed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pos"."delivery_note_lines" ADD CONSTRAINT "delivery_note_lines_note_id_delivery_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "pos"."delivery_notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos"."delivery_notes" ADD CONSTRAINT "delivery_notes_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "core"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos"."delivery_notes" ADD CONSTRAINT "delivery_notes_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "pos"."sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos"."delivery_proofs" ADD CONSTRAINT "delivery_proofs_note_id_delivery_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "pos"."delivery_notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_note_lines_note_line_uq" ON "pos"."delivery_note_lines" USING btree ("note_id","line_no");--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_notes_org_number_uq" ON "pos"."delivery_notes" USING btree ("org_id","number");--> statement-breakpoint
CREATE INDEX "delivery_notes_org_status_idx" ON "pos"."delivery_notes" USING btree ("org_id","status","deliver_on");--> statement-breakpoint
CREATE INDEX "delivery_notes_sale_idx" ON "pos"."delivery_notes" USING btree ("sale_id");--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_proofs_note_kind_uq" ON "pos"."delivery_proofs" USING btree ("note_id","kind");