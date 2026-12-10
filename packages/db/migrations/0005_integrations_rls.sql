ALTER TABLE core.integrations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core.integrations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON core.integrations
  USING (org_id = core.current_org_id()) WITH CHECK (org_id = core.current_org_id());
