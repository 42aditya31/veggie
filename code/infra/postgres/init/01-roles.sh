#!/bin/sh
# Runs once, on the first start of an empty data volume (docker-entrypoint-initdb.d).
# Dev-only passwords. They match the .env.example files and are never used outside local Docker.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v db="$POSTGRES_DB" \
  -v migrator_password=vp_migrator_dev \
  -v admin_app_password=vp_admin_app_dev \
  -v pos_app_password=vp_pos_app_dev \
  -v readonly_password=vp_readonly_dev \
  -f /provisioning/create-roles.sql
