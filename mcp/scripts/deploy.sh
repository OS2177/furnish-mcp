#!/usr/bin/env bash
# Build locally (widget, guide, bundle), then deploy to production.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
url=$(npx vercel deploy --prod --yes 2>/dev/null | grep -o "\"url\": *\"[^\"]*\"" | head -1 | grep -o "https://[^\"]*")
echo "deployed $url"
echo "live: https://iaos21-furnish.vercel.app ($url)"
