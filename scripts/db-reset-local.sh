#!/usr/bin/env bash
# Recreate a local Postgres database with the Supabase auth stub + all migrations.
# Usage: DATABASE_URL=postgres://postgres:postgres@localhost:5432/jobtraide scripts/db-reset-local.sh
set -euo pipefail
DB_URL="${DATABASE_URL:-postgres://postgres:postgres@localhost:5432/jobtraide}"
ADMIN_URL="${DB_URL%/*}/postgres"
DB_NAME="${DB_URL##*/}"
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -q -c "drop database if exists \"$DB_NAME\" with (force)" -c "create database \"$DB_NAME\""
psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$(dirname "$0")/../supabase/local/auth_stub.sql"
for f in "$(dirname "$0")"/../supabase/migrations/*.sql; do
  echo "applying $(basename "$f")"
  psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$f"
done
