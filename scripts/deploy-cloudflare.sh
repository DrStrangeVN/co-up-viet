#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "1. Checking Cloudflare Wrangler authentication..."
if ! npx wrangler whoami >/dev/null 2>&1; then
  echo "Not logged in to Cloudflare. Opening wrangler login..."
  npx wrangler login
fi

echo "2. Building Web UI & syncing assets..."
pnpm --filter @co-up/game-core test
pnpm build:web

echo "3. Deploying Worker + Durable Objects + Web Assets to Cloudflare..."
cd "$ROOT_DIR/apps/backend"
npx wrangler deploy
