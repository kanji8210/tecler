-- Shop isolation for the analytics tables, same policy as 0001.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['analytics.product_day', 'analytics.forecast', 'analytics.reorder_rules'] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %s', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %s USING (org_id = core.current_org_id()) WITH CHECK (org_id = core.current_org_id())',
      t
    );
  END LOOP;
END $$;
