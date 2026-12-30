#!/usr/bin/env bash
set -euo pipefail
# Passive baseline scan against this repository's own disposable demo only.
mkdir -p artifacts/zap
# The image runs as its own non-root zap user. Grant write access only to disposable reports.
chmod a+w artifacts/zap
DEMO_PORT=4189 node demo/server.mjs > artifacts/zap/demo.log 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for i in {1..30}; do
  if curl --fail --silent http://127.0.0.1:4189/health >/dev/null; then break; fi
  sleep 1
done
curl --fail --silent http://127.0.0.1:4189/health >/dev/null
docker run --rm --network host \
  -v "$PWD/artifacts/zap:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:stable@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c \
  zap-baseline.py -t http://127.0.0.1:4189 -r baseline.html -J baseline.json -I -m 1
