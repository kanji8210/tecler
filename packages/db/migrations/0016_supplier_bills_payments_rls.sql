-- Shop isolation for supplier bills, payments and their allocations, same policy as 0001.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'inventory.supplier_bills', 'inventory.supplier_payments', 'inventory.supplier_payment_allocations'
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
