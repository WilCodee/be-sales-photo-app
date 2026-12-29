CREATE TABLE "sales" (
	"submission_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"sale_date" date NOT NULL,
	"item_name" text NOT NULL,
	"category" text NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price" numeric(12, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_submission_id_line_no_pk" PRIMARY KEY("submission_id","line_no"),
	CONSTRAINT "sales_quantity_check" CHECK ("quantity" >= 1),
	CONSTRAINT "sales_unit_price_check" CHECK ("unit_price" >= 0),
	CONSTRAINT "sales_category_check" CHECK ("category" IN ('golocinas', 'ropa', 'libros/papelería', 'belleza', 'regalos', 'otros'))
);
--> statement-breakpoint
CREATE INDEX "sales_sale_date_idx" ON "sales" USING btree ("sale_date");