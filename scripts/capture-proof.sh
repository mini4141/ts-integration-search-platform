#!/usr/bin/env bash
# Capture proof from the running system, never by hand: the demo story end to end.
#   scripts/capture-proof.sh phase1-local   needs scripts/dev-up.sh
#   scripts/capture-proof.sh phase2-cloud   needs scripts/deploy.sh (reads .local/cloud.env)
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
PHASE="${1:?phase1-local or phase2-cloud}"
P="$ROOT/proof/$PHASE"
mkdir -p "$P/logs" "$P/screenshots" "$P/tests"
H=http://host.docker.internal
if [ "$PHASE" = phase2-cloud ]; then
  source scripts/cloud-lib.sh
  PREFIX=cloud-
  export SEARCH_URL="$CLOUD_URL" CONNECTORS_URL=http://localhost:18131
  pf() { kubectl -n "$1" port-forward --address 0.0.0.0 "svc/$2" "$3" >/dev/null 2>&1 & PFS="${PFS:-} $!"; }
  pf tsis connectors 18131:8081; pf tsis elasticsearch 19230:9200; pf monitoring prometheus-server 19130:80
  pf monitoring grafana 13130:80; pf argocd argocd-server 18190:80
  trap 'kill $PFS 2>/dev/null || true' EXIT
  ES=http://localhost:19230; export PROM_URL=http://localhost:19130; GRAFANA="$H:13130"; ARGO="$H:18190"; DOCS="$CLOUD_URL"
  wait_for "port-forwards" 30 curl -sf "$CONNECTORS_URL/healthz"
  in_svc() { local s="$1"; shift; kubectl -n tsis exec "deploy/$s" -- "$@"; }
  collector_logs() { kubectl -n tsis logs deploy/otel-collector --since=3m; }
  export DRILL_MODE=k8s
else
  PREFIX=""
  ES="http://localhost:${ES_PORT}"; export PROM_URL="http://localhost:${PROMETHEUS_PORT}"; GRAFANA="$H:${GRAFANA_PORT}"; DOCS="$H:${SEARCH_PORT}"
  in_svc() { local s="$1"; shift; docker compose exec -T "$s" "$@"; }
  collector_logs() { docker compose logs --no-log-prefix --since 3m otel-collector; }
fi
step() { [ "${FROM:-1}" -le "$1" ]; }
quiet() { grep -vE 'NodeVersionSupportWarning|node >=22|upgrade to node|a\.co/|trace-warnings|bug fixes, and|versions published after|AWS services|^\s*$' || true; }

if step 1; then
  echo "== 1. connector run: 20,000 products, lag followed until searchable"
bash scripts/run-connector.sh partner-a 2>&1 | redact | tee "$P/logs/${PREFIX}kafka-lag.txt"
[ "$PHASE" = phase2-cloud ] && cp "$P/logs/${PREFIX}kafka-lag.txt" "$P/logs/cloud-run.txt"

fi
if step 2; then
  echo "== 2. Elasticsearch: analyzer, query, facets, index count = run count"
bash scripts/es-query.sh "$ES" "$CONNECTORS_URL" 2>&1 | redact | tee "$P/logs/${PREFIX}es-query.txt"

fi
if step 3; then
  echo "== 3. relevance: recall at 5"
python tests/relevance/recall.py "$SEARCH_URL" 0.8 2>&1 | tee "$P/logs/${PREFIX}recall.txt"

fi
if step 4; then
  echo "== 4. MongoDB connector configs and run history"
in_svc connectors node dist/connectors/src/show-runs.js 6 2>&1 | quiet | redact | tee "$P/logs/${PREFIX}mongo-runs.txt"

fi
if step 5; then
  echo "== 5. gRPC Search.Query and REST side by side"
{
  echo "# $(date -u +%FT%TZ) gRPC Search.Query {q: 'television', size: 3} (proto/search.proto)"
  in_svc search node dist/search/src/grpc-client.js localhost:50051 television 2>&1 | quiet
  if [ "$PHASE" = phase2-cloud ]; then
    echo; echo "# the same call from this PC through the public load balancer (port 50051)"
    docker run --rm "$ECR_PREFIX/node:$IMAGE_TAG" node dist/search/src/grpc-client.js "${CLOUD_URL#http://}:50051" television 2>&1 | quiet | head -12
  fi
  echo; echo "# REST GET /search?q=television&size=3"
  curl -s "$SEARCH_URL/search?q=television&size=3" | python -m json.tool | head -30
  echo; echo "# OpenAPI document served at /docs/json"
  curl -s "$SEARCH_URL/docs/json" | json "f\"{d['openapi']} {d['info']['title']} {d['info']['version']}; paths: {', '.join(d['paths'])}\""
} 2>&1 | redact | tee "$P/logs/${PREFIX}grpc-call.txt"

fi
if step 6; then
  echo "== 6. OpenTelemetry: one search request traced end to end"
tid="$(python -c "import secrets; print(secrets.token_hex(16))")"
{
  echo "# $(date -u +%FT%TZ) GET /search?q=couch with traceparent 00-$tid-...-01"
  curl -s -w "\nHTTP %{http_code}\n" -H "traceparent: 00-$tid-$(python -c "import secrets; print(secrets.token_hex(8))")-01" "$SEARCH_URL/search?q=couch&size=3" | tail -1
  sleep 8
  echo; echo "# spans with this trace id in the OpenTelemetry Collector (debug exporter)"
  collector_logs | python scripts/trace-spans.py "$tid"
  echo; echo "# span metrics exported to Prometheus (traces_span_metrics_calls_total, by service)"
  curl -s --get "$PROM_URL/api/v1/query" --data-urlencode 'query=sum by (service_name) (traces_span_metrics_calls_total)' |
    python -c "import json,sys; [print(' ', r['metric'].get('service_name'), r['value'][1]) for r in json.load(sys.stdin)['data']['result']]"
} 2>&1 | redact | tee "$P/logs/${PREFIX}otel-trace.txt"

fi
if step 7; then
  echo "== 7. on-call drill"
bash scripts/drill.sh 2>&1 | redact | tee "$P/logs/${PREFIX}oncall-drill.txt"

fi
if step 8; then
  echo "== 8. Prometheus queries"
{
  echo "# $(date -u +%FT%TZ) Prometheus"
  for q in 'sum by (group) (kafka_consumergroup_lag)' 'sum(connector_records_published_total)' 'sum(worker_enriched_records_total)' \
           'sum(indexer_indexed_records_total)' 'sum by (category) (worker_enriched_records_total)' 'sum by (api) (search_queries_total)' \
           'sum by (status) (oncall_pages_total)' 'histogram_quantile(0.95, sum by (le) (rate(indexer_bulk_duration_seconds_bucket[15m])))'; do
    echo; echo "> $q"
    curl -s --get "$PROM_URL/api/v1/query" --data-urlencode "query=$q" | python -c "import json,sys
for r in json.load(sys.stdin)['data']['result']: print(' ', r['metric'] or '', r['value'][1])"
  done
  echo; echo "> alert rules"
  curl -s "$PROM_URL/api/v1/rules" | python -c "import json,sys
for g in json.load(sys.stdin)['data']['groups']:
    for r in g['rules']: print(f\"  {r['name']:<24} {r['health']:<3} state={r.get('state','-')}\")"
} 2>&1 | tee "$P/logs/${PREFIX}prometheus.txt"

fi
if step 9; then
  echo "== 9. screenshots"
G="$GRAFANA/d/tsis/integration-and-search-pipeline?orgId=1&from=now-15m&to=now&kiosk"
items="[{\"url\":\"$G\",\"out\":\"${PREFIX}02-grafana.png\",\"wait\":9000},
  {\"url\":\"$DOCS/docs\",\"out\":\"${PREFIX}03-openapi.png\",\"wait\":4000}"
if [ "$PHASE" = phase2-cloud ]; then
  items="$items, {\"url\":\"$ARGO/applications\",\"out\":\"cloud-01-argocd.png\",\"wait\":7000},
  {\"url\":\"$ARGO/applications/argocd/tsis?view=tree&resource=\",\"out\":\"cloud-04-argocd-tsis.png\",\"wait\":7000}"
fi
bash scripts/playwright.sh "$P/screenshots" "$items]"
fi
if [ "$PHASE" = phase1-local ]; then   # names the coverage matrix uses
  cp -f "$P/tests/vitest.txt" "$P/logs/vitest.txt" 2>/dev/null || true
  cp -f "$P/tests/pytest.txt" "$P/logs/pytest.txt" 2>/dev/null || true
  cp -f "$P/tests/helm-lint.txt" "$P/logs/helm-lint.txt" 2>/dev/null || true
fi
echo "proof captured in proof/$PHASE"
