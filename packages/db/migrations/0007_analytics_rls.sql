-- Shop isolation for reorder rules and forecasts, same policy as 0001.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['inventory.reorder_rules', 'inventory.demand_forecasts'] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %s', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %s USING (org_id = core.current_org_id()) WITH CHECK (org_id = core.current_org_id())',
      t
    );
  END LOOP;
END $$;
--> statement-breakpoint
-- Sales by product and day, for analytics.
CREATE INDEX IF NOT EXISTS sale_lines_org_product_idx ON pos.sale_lines (org_id, product_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS stock_mv_org_created_idx ON inventory.stock_movements (org_id, created_at);
