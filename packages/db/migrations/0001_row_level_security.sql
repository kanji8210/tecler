-- Row-level security: every business table only shows rows for the shop in `app.org_id`.
-- withTenant() sets it per transaction. FORCE applies the policy to the table owner too.
-- Superusers bypass RLS, so the app must connect as an ordinary role (see docs/database.md).
CREATE OR REPLACE FUNCTION core.current_org_id() RETURNS text
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.org_id', true), '') $$;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'core.org_settings', 'core.branches', 'core.events', 'core.audit_log',
    'inventory.products', 'inventory.stock_movements',
    'pos.sales', 'pos.sale_lines', 'pos.payments', 'pos.invoice_counters'
  ] LOOP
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
-- Current stock per product and branch, summed from the ledger.
CREATE OR REPLACE VIEW inventory.stock_levels WITH (security_invoker = true) AS
  SELECT org_id, branch_id, product_id, sum(quantity) AS on_hand
  FROM inventory.stock_movements
  GROUP BY org_id, branch_id, product_id;
