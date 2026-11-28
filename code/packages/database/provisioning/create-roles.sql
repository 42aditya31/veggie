-- One-time provisioning of the database roles (14 §2.2). It runs as a superuser once per
-- environment, BEFORE the first migration, connected to the target database:
--
--   psql -v ON_ERROR_STOP=1 -d veggiepoint \
--        -v db=veggiepoint \
--        -v migrator_password=… -v admin_app_password=… \
--        -v pos_app_password=…  -v readonly_password=… \
--        -f create-roles.sql
--
-- Local Docker runs it automatically (infra/postgres/init/01-roles.sh) with dev-only passwords.
-- In production, the operator supplies passwords from the secret store and they are never committed.
-- Roles are cluster-level and the migrator logs in as one of them, so they cannot be created by
-- a migration (ADR-015).

CREATE ROLE vp_owner NOLOGIN;

CREATE ROLE vp_migrator LOGIN PASSWORD :'migrator_password' IN ROLE vp_owner;
-- Every migrator session acts as vp_owner, so all objects (and Kysely's bookkeeping tables) are
-- owned by vp_owner.
ALTER ROLE vp_migrator SET role = 'vp_owner';

CREATE ROLE vp_admin_app LOGIN PASSWORD :'admin_app_password';
CREATE ROLE vp_pos_app   LOGIN PASSWORD :'pos_app_password';
CREATE ROLE vp_readonly  LOGIN PASSWORD :'readonly_password';

ALTER ROLE vp_admin_app SET statement_timeout = '10s';
ALTER ROLE vp_admin_app SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE vp_admin_app SET lock_timeout = '3s';
ALTER ROLE vp_pos_app   SET statement_timeout = '10s';
ALTER ROLE vp_pos_app   SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE vp_pos_app   SET lock_timeout = '3s';

-- 14 §1: the database stores instants in UTC; business dates are computed in Asia/Kolkata.
ALTER DATABASE :"db" SET timezone TO 'UTC';

REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT, CREATE, TEMPORARY ON DATABASE :"db" TO vp_owner;
GRANT CONNECT ON DATABASE :"db" TO vp_migrator, vp_admin_app, vp_pos_app, vp_readonly;

-- `public` holds only Kysely's migration bookkeeping. No application role may use it.
ALTER SCHEMA public OWNER TO vp_owner;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
