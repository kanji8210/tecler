-- Let the app role use tables added by migrations, when the migrator runs as another role
-- (for example postgres locally). Skipped where there is no tecler_app role.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tecler_app') THEN
    GRANT USAGE ON SCHEMA core, inventory, pos TO tecler_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA core, inventory, pos TO tecler_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA core, inventory, pos TO tecler_app;
  END IF;
END $$;
