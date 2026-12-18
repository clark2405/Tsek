#!/usr/bin/env bash
# Applies the migrations to a fresh database and runs the schema checks.
# Needs a Postgres 15+ server. Set PGHOST, PGPORT, PGUSER (a superuser) as
# for psql; the test database is dropped and made again each run.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
db="${TSEK_TEST_DB:-tsek_schema_test}"

psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $db" -c "create database $db"
# Roles are cluster-wide; make them once.
if ! psql -X -tA -d postgres -c "select 1 from pg_roles where rolname = 'authenticated'" | grep -q 1; then
  psql -X -q -v ON_ERROR_STOP=1 -d "$db" -c "create role anon nologin noinherit" \
    -c "create role authenticated nologin noinherit" -c "create role service_role nologin noinherit bypassrls"
fi
sed '/^create role /d' "$here/supabase-shim.sql" | psql -X -q -v ON_ERROR_STOP=1 -d "$db"
for f in "$here"/../migrations/*.sql; do
  psql -X -q -v ON_ERROR_STOP=1 -d "$db" -f "$f"
done
psql -X -v ON_ERROR_STOP=1 -d "$db" -f "$here/schema-test.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'
