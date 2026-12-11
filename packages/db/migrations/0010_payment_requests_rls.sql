-- Shop isolation for till payment requests, same policy as 0001.
ALTER TABLE pos.payment_requests ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE pos.payment_requests FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON pos.payment_requests
  USING (org_id = core.current_org_id()) WITH CHECK (org_id = core.current_org_id());
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tecler_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON pos.payment_requests TO tecler_app;
  END IF;
END $$;
