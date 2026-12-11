#!/bin/sh
# Container start: apply migrations, seed the demo data (idempotent), start the API.
set -e
echo "Applying database migrations..."
npx prisma migrate deploy
echo "Seeding demo data..."
node dist/prisma/seed.js
echo "Starting OptionLens API..."
exec node dist/src/main.js
