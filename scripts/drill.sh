#!/usr/bin/env bash
# On-call drill: stop the indexer, run a connector, the IndexerLagNotDraining alert fires and pages,
# follow runbooks/indexer-lag.md to restore the indexer, lag drains, the alert resolves.
#   scripts/drill.sh                                  Compose
#   DRILL_MODE=k8s PROM_URL=... CONNECTORS_URL=... scripts/drill.sh    Kubernetes (ArgoCD restores the indexer)
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
MODE="${DRILL_MODE:-compose}"
PROM="${PROM_URL:-http://localhost:${PROMETHEUS_PORT}}"
C="$CONNECTORS_URL"
ALERT=IndexerLagNotDraining
start=$(date +%s)
t() { printf '+%3ss' $(( $(date +%s) - start )); }
alert_state() {
  curl -s "$PROM/api/v1/alerts" | python -c "import json,sys
a=[x['state'] for x in json.load(sys.stdin)['data']['alerts'] if x['labels']['alertname']=='$ALERT']
print(a[0] if a else 'inactive')"
}
indexer_lag() { curl -s "$C/lag" | json "[g['lag'] for g in d if g['group']=='indexer'][0]"; }
pages() { curl -s "$C/oncall/pages" | json "' '.join(p['status'] + ':' + ','.join(a['alertname'] for a in p['alerts']) for p in d if any(a['alertname']=='$ALERT' for a in p['alerts']))"; }
status() { echo "$(t)  indexer_lag=$(indexer_lag)  alert=$(alert_state)  pages=[$(pages)]"; }

echo "# $(date -u +%FT%TZ) on-call drill ($MODE): alert $ALERT, runbook runbooks/indexer-lag.md"
status
echo; echo "$(t)  1. failure: stop the indexer"
if [ "$MODE" = k8s ]; then kubectl -n tsis scale deploy/indexer --replicas=0; kubectl -n tsis rollout status deploy/indexer --timeout=60s >/dev/null
else docker compose stop indexer 2>&1 | tail -1; fi
echo "$(t)  2. traffic: run connector partner-b (5,000 records)"
curl -sf -X POST "$C/connectors/partner-b/runs" | json "'   run ' + d['_id']"
echo "$(t)  3. wait for the alert to fire and page on-call"
for _ in $(seq 1 60); do
  status; [ "$(alert_state)" = firing ] && pages | grep -q "firing:" && break; sleep 5
done
[ "$(alert_state)" = firing ] || { echo "alert did not fire"; exit 1; }
echo; echo "# page received by the mock pager"
curl -s "$C/oncall/pages" | python -c "import json,sys; print(json.dumps([p for p in json.load(sys.stdin) if p['status']=='firing'][-1], indent=1))"

echo; echo "$(t)  4. runbook step 3: restore the indexer"
if [ "$MODE" = k8s ]; then
  # GitOps restore: the desired state in Git has one indexer replica; a sync puts it back.
  pw="$(kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d)"
  kubectl -n argocd exec deploy/argocd-server -- argocd login localhost:8080 --plaintext --username admin --password "$pw" >/dev/null
  kubectl -n argocd exec deploy/argocd-server -- argocd app get tsis --refresh | grep -E '^(Name|Sync Status|Health Status)|Deployment.*indexer'
  kubectl -n argocd exec deploy/argocd-server -- argocd app sync tsis --resource apps:Deployment:indexer --timeout 120 | grep -E 'indexer|Phase|Message' | head -5
  kubectl -n tsis rollout status deploy/indexer --timeout=180s
else docker compose start indexer 2>&1 | tail -1; fi
echo "$(t)  5. verify: lag drains and the alert resolves"
for _ in $(seq 1 90); do
  status; [ "$(indexer_lag)" = 0 ] && [ "$(alert_state)" = inactive ] && pages | grep -q "resolved:" && break; sleep 5
done
[ "$(alert_state)" = inactive ] && [ "$(indexer_lag)" = 0 ] && pages | grep -q "resolved:" || { echo "not recovered"; exit 1; }
echo; echo "$(t)  drill passed: alert fired, on-call paged, indexer restored by the runbook, lag 0, alert resolved"
