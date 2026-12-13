#!/usr/bin/env bash
# Phase 1 on Kubernetes: kind cluster, ArgoCD, app of apps from GitHub (platform chart with Kafka, Elasticsearch,
# MongoDB, s3mock; Prometheus, Alertmanager, Grafana), the headline run and the drill with a GitOps restore.
# Saves logs and ArgoCD screenshots, then deletes the cluster.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
CLUSTER=tsis
export KUBECONFIG="$(winpath "$ROOT/.local/kubeconfig-kind")"
P=proof/phase1-local
mkdir -p .local "$P/logs" "$P/screenshots"
PFS=""
pf() { kubectl -n "$1" port-forward --address 0.0.0.0 "svc/$2" "$3" >/dev/null 2>&1 & PFS="$PFS $!"; }
cleanup() { kill $PFS 2>/dev/null || true; [ "${KEEP:-0}" = 1 ] || kind delete cluster --name "$CLUSTER" --kubeconfig "$KUBECONFIG" >/dev/null 2>&1 || true; }
trap cleanup EXIT
{
  echo "# $(date -u +%FT%TZ) kind cluster '$CLUSTER', ArgoCD app of apps from GitHub at $(git rev-parse --short HEAD)"
  kind get clusters 2>/dev/null | grep -qx "$CLUSTER" || kind create cluster --name "$CLUSTER" --kubeconfig "$KUBECONFIG" --wait 180s
  docker compose build -q connectors worker
  # Only the project's own images; the node pulls the official images itself (removed with the cluster).
  kind load docker-image --name "$CLUSTER" tsis-node:local tsis-worker:local >/dev/null
  printf 'image: {tag: local, pullPolicy: Never}\n' > .local/values-kind.yaml
  bash scripts/argocd-root.sh .local/values-kind.yaml
  echo; helm list -A
  echo; kubectl get pods -A -o wide | grep -vE '^kube-system|^local-path'
  echo; echo "# feed files into the in-cluster S3 stand-in"
  bash scripts/gen-feeds.sh >/dev/null
  for f in partner-a.jsonl partner-b.csv; do
    kubectl -n tsis exec -i deploy/connectors -- sh -c "cat > /tmp/$f" < "feeds/$f"
    kubectl -n tsis exec deploy/connectors -- node dist/connectors/src/upload-feed.js "/tmp/$f" "$f" 2>/dev/null
  done
  pf tsis connectors 18121:8081; pf tsis search 18120:80; pf monitoring prometheus-server 19120:80; pf argocd argocd-server 18180:80
  wait_for "port-forwards" 30 curl -sf http://localhost:18121/healthz
  UPLOAD=none bash scripts/seed.sh http://localhost:18121
  echo; bash scripts/run-connector.sh partner-a http://localhost:18121 http://localhost:18120
} 2>&1 | tee "$P/logs/kind-argocd.txt"
DRILL_MODE=k8s PROM_URL=http://localhost:19120 CONNECTORS_URL=http://localhost:18121 bash scripts/drill.sh 2>&1 | tee "$P/logs/kind-oncall-drill.txt"
sleep 15   # ArgoCD shows the drill's sync
bash scripts/playwright.sh "$ROOT/$P/screenshots" '[
  {"url":"http://host.docker.internal:18180/applications","out":"01-argocd.png","wait":7000},
  {"url":"http://host.docker.internal:18180/applications/argocd/tsis?view=tree&resource=","out":"04-argocd-tsis.png","wait":7000}
]'
