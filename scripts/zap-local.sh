#!/usr/bin/env bash
set -euo pipefail
# Passive baseline scan against this repository's own disposable demo only.
mkdir -p artifacts/zap
DEMO_PORT=4189 node demo/server.mjs > artifacts/zap/demo.log 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for i in {1..30}; do
  if curl --fail --silent http://127.0.0.1:4189/health >/dev/null; then break; fi
  sleep 1
done
curl --fail --silent http://127.0.0.1:4189/health >/dev/null
docker run --rm --network host -u "$(id -u):$(id -g)" \
  -v "$PWD/artifacts/zap:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t http://127.0.0.1:4189 -r baseline.html -J baseline.json -I -m 1
