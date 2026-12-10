#!/bin/sh
# Container entrypoint: optional one-off tasks, then hand over PID 1 to the main process.
set -e

if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
  echo "Applying database migrations..."
  npx prisma migrate deploy
fi

if [ "${SEED_ON_START:-false}" = "true" ]; then
  echo "Seeding demo data (idempotent)..."
  node dist/scripts/seed.js
fi

# exec → the Node process receives SIGTERM directly and can shut down gracefully.
exec "$@"
