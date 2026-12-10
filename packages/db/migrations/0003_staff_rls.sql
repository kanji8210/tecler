-- Shop isolation for the staff and department tables, same policy as 0001.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['core.departments', 'core.staff', 'core.staff_branches', 'core.staff_access'] LOOP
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
-- The audit log is append-only: the app may add entries but never change or remove them.
CREATE OR REPLACE FUNCTION core.audit_log_immutable() RETURNS trigger
  LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit_log is append-only'; END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS audit_log_no_change ON core.audit_log;
--> statement-breakpoint
CREATE TRIGGER audit_log_no_change BEFORE UPDATE OR DELETE ON core.audit_log
  FOR EACH ROW EXECUTE FUNCTION core.audit_log_immutable();
