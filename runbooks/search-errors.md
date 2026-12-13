# Runbook: SearchErrors

**Alert.** More than 0.1 search requests per second return 5xx for 2 minutes.

1. Confirm: Grafana search panels; `curl $SEARCH_URL/healthz` shows the Elasticsearch status.
2. Elasticsearch red or unreachable: check the `elasticsearch` pod or container (memory, restarts). The index can be rebuilt by re-running the connectors (`scripts/run-connector.sh partner-a`).
3. Search pods crashing: `kubectl -n tsis logs deploy/search --previous`; roll back by reverting the commit and letting ArgoCD sync.
4. Verify: 5xx rate back to zero, alert resolved.
