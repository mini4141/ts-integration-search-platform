#!/usr/bin/env bash
# Shared helpers. Source from other scripts.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export ROOT
cd "$ROOT"
[ -f .env ] || cp .env.example .env
set -a; source .env; set +a

export PROJECT=ts-integration-search-platform
export LABEL="project=$PROJECT"
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*'   # keep container paths untouched under Git Bash
export HELM_CACHE_HOME="$ROOT/.local/helm/cache" HELM_CONFIG_HOME="$ROOT/.local/helm/config" HELM_DATA_HOME="$ROOT/.local/helm/data"
export SEARCH_URL="${SEARCH_URL:-http://localhost:${SEARCH_PORT:-18110}}"
export CONNECTORS_URL="${CONNECTORS_URL:-http://localhost:${CONNECTORS_PORT:-18111}}"
export NODE_IMAGE=node:20-bookworm-slim PYTHON_IMAGE=python:3.12-slim-bookworm
export PLAYWRIGHT_IMAGE=mcr.microsoft.com/playwright:v1.49.1-noble ARGOCD_IMAGE=quay.io/argoproj/argocd:v3.2.6
export ARGOCD_CHART=10.20.9 PROMETHEUS_CHART=31.2.0 GRAFANA_CHART=10.5.15

log() { printf '[%s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }
winpath() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }
wait_for() { # description, tries (2 s apart), command...
  local what="$1" tries="$2"; shift 2
  for _ in $(seq 1 "$tries"); do "$@" >/dev/null 2>&1 && return 0; sleep 2; done
  echo "timeout waiting for $what" >&2; return 1
}
# pnpm, tsc and vitest in the Node 20 image; node_modules and the store live in labelled volumes.
node_run() {
  docker volume create --label "$LABEL" tsis-node-modules >/dev/null
  docker volume create --label "$LABEL" tsis-pnpm-store >/dev/null
  docker run --rm --label "$LABEL" --add-host host.docker.internal:host-gateway \
    -v "$(winpath "$ROOT"):/app" -v tsis-node-modules:/app/node_modules -v tsis-pnpm-store:/pnpm-store -w /app "$@"
}
pnpm_cmd() { echo "npm i -g --silent pnpm@9.15.9 >/dev/null 2>&1 && pnpm config set store-dir /pnpm-store >/dev/null && pnpm install --frozen-lockfile --silent && $*"; }
json() { python -c "import json,sys; d=json.load(sys.stdin); print(eval(sys.argv[1], {'d': d}))" "$1"; }
# Cloud scripts replace this with a real redaction filter.
redact() { cat; }
