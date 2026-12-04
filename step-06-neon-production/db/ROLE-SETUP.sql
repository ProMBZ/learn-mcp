-- Run as the Neon project owner on the Step 06 branch.
-- Replace the password with a strong random value and never commit it.
CREATE ROLE gearstock_app LOGIN PASSWORD 'REPLACE_WITH_A_LONG_RANDOM_PASSWORD';
GRANT CONNECT ON DATABASE neondb TO gearstock_app;
ALTER ROLE gearstock_app NOBYPASSRLS;
