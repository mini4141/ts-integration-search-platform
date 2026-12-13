#!/usr/bin/env bash
# Start the local stack (Compose), then load the demo data.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
log "building images and starting the stack"
docker compose up -d --build --wait
bash scripts/seed.sh
log "search: $SEARCH_URL/search?q=tv   docs: $SEARCH_URL/docs   connectors: $CONNECTORS_URL/runs"
log "grafana: http://localhost:${GRAFANA_PORT}/d/tsis   prometheus: http://localhost:${PROMETHEUS_PORT}"
