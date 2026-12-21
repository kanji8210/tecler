-- One connection string is enough on hosted Postgres (Neon via Vercel).
-- Hosted owner roles such as Neon's neondb_owner can have BYPASSRLS, which would skip
-- shop isolation. This creates tecler_app as a NOLOGIN role (when the migrator may create
-- roles), grants it the app's tables and lets the migrating role switch to it.
-- withTenant() switches to tecler_app for each transaction, so row-level security always applies.
-- Locally, where tecler_app is a LOGIN role the app connects as, this only refreshes the grants.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tecler_app') THEN
    BEGIN
      CREATE ROLE tecler_app NOLOGIN NOBYPASSRLS;
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'Cannot create role tecler_app; create it yourself (see docs/database.md)';
    END;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tecler_app') THEN
    GRANT USAGE ON SCHEMA public, core, inventory, pos TO tecler_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public, core, inventory, pos TO tecler_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public, core, inventory, pos TO tecler_app;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA core TO tecler_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public, core, inventory, pos GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO tecler_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public, core, inventory, pos GRANT USAGE, SELECT ON SEQUENCES TO tecler_app;

    -- Postgres 16+ makes the creator an admin of the new role without SET, so check SET there.
    IF current_user <> 'tecler_app' AND NOT pg_has_role(current_user, 'tecler_app',
         CASE WHEN current_setting('server_version_num')::int >= 160000 THEN 'SET' ELSE 'MEMBER' END) THEN
      BEGIN
        EXECUTE format('GRANT tecler_app TO %I', current_user);
      EXCEPTION WHEN insufficient_privilege OR invalid_grant_operation THEN
        RAISE NOTICE 'Role % cannot switch to tecler_app; connect the app as tecler_app instead', current_user;
      END;
    END IF;
  END IF;
END $$;
