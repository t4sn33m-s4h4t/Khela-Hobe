#!/usr/bin/env bash
# Build the Worker bundle (single file for cf.py deploy) and deploy it.
# Usage: ./worker/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
./node_modules/.bin/esbuild worker/src/index.js --bundle --platform=browser \
  --format=esm --outfile=worker/dist/worker.js --log-level=warning
python3 ~/workspace/custom-connectors/custom.cloudflare/bin/cf.py deploy \
  93955ab12363ea1257db34c8f76a5bb0 khela-hobe-tcg-api \
  worker/dist/worker.js worker/deploy-metadata.json
