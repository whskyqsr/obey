#!/bin/bash
# Installs, starts the dev API on :3000 (DEV_AUTH=1, Postgres from the workflow's service) and seeds it.
# Run from the repo root. Writes /tmp/api-ready when done, /tmp/api-failed if it gave up.
set -uo pipefail
{
  pnpm install --frozen-lockfile &&
  (cd apps/api && DEV_AUTH=1 PORT=3000 nohup pnpm exec tsx src/server.ts > /tmp/api.log 2>&1 &) &&
  for i in $(seq 1 90); do curl -sf localhost:3000/health >/dev/null && break; sleep 2; done &&
  curl -sf localhost:3000/health >/dev/null &&
  bash apps/android/shots/seed/seed.sh &&
  touch /tmp/api-ready
} > /tmp/api-setup.log 2>&1 || touch /tmp/api-failed
