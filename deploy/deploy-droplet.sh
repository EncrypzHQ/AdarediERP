#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

echo "==> Deploying AdarediERP in $APP_DIR"

if [ ! -f ".env.local" ]; then
  echo "ERROR: .env.local not found in $APP_DIR"
  echo "Copy .env.example to .env.local and fill in DATABASE_URL, CURFOX_*, TEXTLK_*, and ERP_ADMIN_PASSWORD first."
  exit 1
fi

if ! grep -q "^ERP_ADMIN_PASSWORD=.\+" .env.local; then
  echo "WARNING: ERP_ADMIN_PASSWORD is empty in .env.local! Set a strong password before exposing publicly."
fi

echo "==> Pulling latest code from Git..."
git pull origin main

echo "==> Installing dependencies..."
npm ci

echo "==> Building Next.js production bundle..."
rm -rf .next
NODE_OPTIONS="--max-old-space-size=1024" npm run build

echo "==> Starting / reloading PM2 process (adaredi-erp on 127.0.0.1:3001)..."
if pm2 describe adaredi-erp > /dev/null 2>&1; then
  pm2 reload ecosystem.config.cjs --update-env
else
  pm2 start ecosystem.config.cjs
fi

pm2 save
echo "==> Done! AdarediERP is running on http://127.0.0.1:3001"
