# Runbook: IndexerLagNotDraining / KafkaConsumerLagHigh

**Alert.** `IndexerLagNotDraining` (page): records wait in `feed.enriched` and the indexer has written nothing for 30 s. `KafkaConsumerLagHigh` (warning): a consumer group is more than 50,000 records behind for 2 minutes.

**Impact.** New and changed products are not searchable. Search itself keeps answering from the current index.

## 1. Confirm (2 minutes)

- Grafana "Integration and search pipeline": the indexer lag panel is flat and high, the indexed line is at zero.
- Lag per group: `curl $CONNECTORS_URL/lag`. Only `indexer` behind means the indexer; `enricher` behind as well means the Python worker or Kafka.

## 2. Find the cause

| Where | Compose | Kubernetes |
|---|---|---|
| Is it running? | `docker compose ps indexer` | `kubectl -n tsis get deploy indexer` (0 replicas?) and `kubectl -n tsis get pods -l app=indexer` |
| Why did it stop? | `docker compose logs --tail 50 indexer` | `kubectl -n tsis logs deploy/indexer --tail 50` / `--previous` |
| Elasticsearch healthy? | `curl localhost:19210/_cluster/health` | `kubectl -n tsis exec deploy/search -- node -e "fetch('http://elasticsearch:9200/_cluster/health').then(r=>r.text()).then(console.log)"` |

A consumer crash (for example an unreadable message) exits the process; the container restarts and the log names the error.

## 3. Restore

- **Compose:** `docker compose start indexer` (or `up -d indexer` after a code fix).
- **Kubernetes:** the desired state lives in Git. A manual change (scaled to 0, edited image) shows as OutOfSync in ArgoCD. Sync the indexer back:
  `argocd app sync tsis --resource apps:Deployment:indexer`
  For a code fix, merge it and let ArgoCD deploy the new image tag; never edit the Deployment by hand.

## 4. Verify

- `curl $CONNECTORS_URL/lag`: `indexer` back to 0.
- The alert goes inactive and the pager receives a `resolved` notification.
- `curl $CONNECTORS_URL/runs?limit=1`: the latest run is `complete` with `indexed == count`.

## 5. Afterwards

Write what happened, how long search was stale (alert start to resolved) and what prevents a repeat.

The drill (`scripts/drill.sh`, `DRILL_MODE=k8s` on a cluster) rehearses steps 1 to 4.
