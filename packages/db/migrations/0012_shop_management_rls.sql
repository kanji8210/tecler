-- Shop isolation for suppliers, purchasing, returns, adjustments, customers, staff charges
-- and document numbers, same policy as 0001.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'core.customers', 'core.staff_charges', 'core.document_counters',
    'inventory.suppliers', 'inventory.purchase_orders', 'inventory.purchase_order_lines',
    'inventory.goods_receipts', 'inventory.goods_receipt_lines',
    'inventory.supplier_returns', 'inventory.supplier_return_lines',
    'inventory.stock_adjustments', 'inventory.stock_adjustment_lines'
  ] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %s', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %s USING (org_id = core.current_org_id()) WITH CHECK (org_id = core.current_org_id())',
      t
    );
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tecler_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO tecler_app', t);
    END IF;
  END LOOP;
END $$;
