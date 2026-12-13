-- Shop isolation for product sections, same policy as 0001.
ALTER TABLE inventory.sections ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE inventory.sections FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON inventory.sections;--> statement-breakpoint
CREATE POLICY tenant_isolation ON inventory.sections
  USING (org_id = core.current_org_id())
  WITH CHECK (org_id = core.current_org_id());--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tecler_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON inventory.sections TO tecler_app;
  END IF;
END $$;
