import { pgTable, uuid, integer, date, text, numeric, timestamp, primaryKey, index } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { CATEGORIES } from '../domain/categories.ts';

export const sales = pgTable(
  'sales',
  {
    submission_id: uuid('submission_id').notNull(),
    line_no: integer('line_no').notNull(),
    sale_date: date('sale_date').notNull(),
    item_name: text('item_name').notNull(),
    category: text('category').notNull(),
    quantity: integer('quantity').notNull(),
    unit_price: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.submission_id, table.line_no] }),
    saleDateIdx: index('sales_sale_date_idx').on(table.sale_date),
    quantityCheck: sql`CHECK (${table.quantity} >= 1)`,
    unitPriceCheck: sql`CHECK (${table.unit_price} >= 0)`,
    categoryCheck: sql`CHECK (${table.category} IN (${CATEGORIES.map((c) => `'${c}'`).join(', ')}))`,
  }),
);

export type SalesInsert = typeof sales.$inferInsert;
export type SalesSelect = typeof sales.$inferSelect;
