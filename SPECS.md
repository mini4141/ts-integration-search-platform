# SPECS.md: TypeScript Integration and Search Platform

## 1. Summary

A catalogue integration and search backend. Connectors read partner feed files from S3 and publish product records to Kafka. A Python worker cleans and enriches each record, an indexer writes Elasticsearch, and a TypeScript search service answers queries with ranking, synonyms and facets. MongoDB holds connector configuration and run history. ArgoCD delivers every service from Git.

**Demo story:**
1. Start the stack and open the connector run history.
2. Run a connector for 20,000 products and watch Kafka lag fall.
3. Search with a synonym, a facet and a boosted field.
4. Show the relevance log (recall at 5).
5. Stop the indexer, see the lag alert, follow the runbook.
6. Show ArgoCD synced and the Grafana dashboard.

## 2. Requirement coverage matrix

Each row is a requirement found in the mapped jobs, in generic words (no company names). `Covered by` points to code or config. `Proof` points to a file in `proof/`.

| Requirement | Covered by | Proof |
|---|---|---|
| TypeScript and Node.js services | `connectors/`, `indexer/`, `search/` | `logs/vitest.txt` |
| Elasticsearch indexing and search (analyzers, facets, boosts) | `search/`, `indexer/` | `logs/es-query.txt` |
| Search relevance measurement | `tests/relevance` | `logs/recall.txt` |
| Apache Kafka pipelines | `connectors/`, `worker/` | `logs/kafka-lag.txt` |
| MongoDB | `connectors/runs` | `logs/mongo-runs.txt` |
| gRPC | `proto/`, `search/` | `logs/grpc-call.txt` |
| Python worker | `worker/` | `logs/pytest.txt` |
| Kubernetes, Helm | `charts/` | `logs/helm-lint.txt` |
| GitOps with ArgoCD | `gitops/` | `screenshots/01-argocd.png` |
| Terraform on AWS | `infra/` | `phase2-cloud/resources.txt` |
| OpenTelemetry, Prometheus, Grafana, alerting | `observability/` | `screenshots/02-grafana.png` |
| On-call practice and runbooks, CI/CD, image scanning | `runbooks/`, `.github/workflows` | `logs/oncall-drill.txt` |

Mapped jobs (internal, kept out of the repo): 15, 19. Headline items: TypeScript and Node, Kafka, Elasticsearch, MongoDB, gRPC, Kubernetes, Terraform, ArgoCD, Python.

## 3. Architecture

```mermaid
flowchart LR
  S3[(Feed files S3)] --> CN[Node connectors]
  CN --> K[Kafka]
  K --> WK[Python enrichment worker]
  WK --> K2[Kafka enriched]
  K2 --> IX[Indexer]
  IX --> ES[(Elasticsearch)]
  U[Client] --> SR[Search service REST and gRPC]
  SR --> ES
  CN --> MG[(MongoDB runs)]
  SR --> OT[OTel] --> PR[Prometheus] --> GF[Grafana]
  AC[ArgoCD] --> SR
```

## 4. Repository layout

```
connectors/     Node connectors and run history
worker/         Python enrichment worker
indexer/        Kafka to Elasticsearch
search/         Fastify and gRPC search service
proto/          Protobuf
tests/          relevance set, integration
charts/         Helm
gitops/         ArgoCD app of apps
observability/  dashboards, rules
runbooks/       on-call runbooks
infra/          Terraform
scripts/  docs/  proof/
```

## 5. Features (end-to-end)

### F1: Connectors
- `run-connector.sh <partner>` reads a feed file and publishes records to Kafka; the run is stored in MongoDB.
- **Accept:** a run for 20,000 products is stored with a count and a duration.

### F2: Enrichment
- Python worker normalises fields, adds a category and a popularity score, publishes enriched records.
- **Accept:** enriched records carry a category and a score.

### F3: Indexing
- The indexer writes Elasticsearch with a custom analyzer and a synonym file.
- **Accept:** the index document count equals the run count.

### F4: Search service
- REST `GET /search?q=&category=` and gRPC `Search`; facets by category, boost on popularity.
- **Accept:** a synonym query returns the expected top hit and facet counts.

### F5: Operations
- Lag and error alerts with a runbook; ArgoCD deploys everything; OpenTelemetry traces a request end to end.
- **Accept:** the drill raises and clears the lag alert.

## 6. Data model

- `run(id, partner, count, started_at, status)` in MongoDB
- `connector(id, partner, schedule, mapping)` in MongoDB
- Elasticsearch index `products`: `title`, `category`, `price`, `popularity`

## 7. Interfaces

- **REST:** `GET /search`, `GET /runs`, `/healthz`
- **gRPC:** `Search.Query`
- **Kafka topics:** `feed.raw`, `feed.enriched`

## 8. Test plan

| Layer | Test |
|---|---|
| Unit | Vitest and pytest |
| Integration | Testcontainers: Kafka, Elasticsearch, MongoDB; one test per F1 to F4 |
| Relevance | 10 judged queries, recall at 5 |
| Drill | `drill.sh` stops the indexer and restores it |
| Chart | `helm lint`, Trivy gate |

## 9. Phase 1: Local

Docker Compose runs Kafka, Elasticsearch, MongoDB and MinIO; services run as containers; kind runs the Helm chart with ArgoCD once. Local stand-ins: MinIO for S3, MongoDB for DocumentDB.

- [ ] `tests/`: Vitest, pytest, integration, relevance
- [ ] `logs/`: Kafka lag, ES query, recall, drill
- [ ] `screenshots/01-argocd.png`, `02-grafana.png`

## 10. Phase 2: Cloud (AWS)

| Local | AWS |
|---|---|
| Kafka pod | Kafka pod on EKS |
| Elasticsearch pod | Elasticsearch pod on EKS |
| MongoDB | DocumentDB |
| MinIO | S3 |
| kind | EKS |
| local registry | ECR |

`scripts/deploy.sh`:
1. `terraform apply` creates VPC, EKS, ECR, DocumentDB, S3 and Secrets Manager entries.
2. Push images, install ArgoCD and sync the app of apps.
3. Upload the feed file and seed connector configs.
4. Run the connector, the search queries and the on-call drill; capture outputs.

- [ ] `screenshots/01-cloud-argocd.png`, `02-cloud-grafana.png`
- [ ] `logs/cloud-run.txt`, `resources.txt`

## 11. Phase 3: Destroy

`destroy.sh` deletes ArgoCD apps and LoadBalancers, empties S3 and ECR and runs `terraform destroy`. `verify-destroyed.sh` checks for no EKS, DocumentDB, load balancers or volumes.

## 12. Out of scope

No real partner APIs, no learning to rank, no multi-region.
