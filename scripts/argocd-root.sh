#!/usr/bin/env bash
# Install ArgoCD on the current cluster and create the root Application (app of apps) for this commit.
#   scripts/argocd-root.sh <platform values file>      the file holds environment values for charts/tsis
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
VALUES="${1:?platform values file}"
REV="$(git rev-parse HEAD)"
git fetch -q origin main && git merge-base --is-ancestor "$REV" origin/main || { echo "commit $REV is not on origin/main: push first (ArgoCD reads GitHub)"; exit 1; }
helm repo add argo https://argoproj.github.io/argo-helm --force-update >/dev/null
log "argocd (chart $ARGOCD_CHART)"
helm upgrade --install argocd argo/argo-cd --version "$ARGOCD_CHART" -n argocd --create-namespace \
  -f gitops/bootstrap/argocd-values.yaml --wait --timeout 10m >/dev/null
log "root application at $REV"
mkdir -p .local
{
  cat <<EOF2
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: root
  namespace: argocd
spec:
  project: default
  source:
    repoURL: https://github.com/mini4141/ts-integration-search-platform.git
    targetRevision: $REV
    path: gitops
    helm:
      valuesObject:
        revision: $REV
        platform:
EOF2
  sed 's/^/          /' "$VALUES"
  cat <<EOF2
  destination: {server: https://kubernetes.default.svc, namespace: argocd}
  syncPolicy:
    automated: {prune: true, selfHeal: true}
EOF2
} > .local/root-app.yaml
kubectl apply -f .local/root-app.yaml >/dev/null
log "waiting for every application to be Synced and Healthy"
for _ in $(seq 1 120); do
  status="$(kubectl -n argocd get applications -o jsonpath='{range .items[*]}{.metadata.name}={.status.sync.status}/{.status.health.status} {end}' 2>/dev/null)"
  n="$(wc -w <<<"$status")"
  if [ "$n" -ge 5 ] && ! tr ' ' '\n' <<<"$status" | sed '/^$/d' | grep -qvE '=Synced/Healthy$'; then break; fi
  sleep 10
done
log "applications: $status"
kubectl -n argocd get applications
tr ' ' '\n' <<<"$status" | sed '/^$/d' | grep -qvE '=Synced/Healthy$' && { echo "not all applications healthy"; exit 1; } || true
