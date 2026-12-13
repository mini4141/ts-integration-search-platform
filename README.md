# TypeScript Integration and Search Platform

[![ci](https://github.com/mini4141/ts-integration-search-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/mini4141/ts-integration-search-platform/actions/workflows/ci.yml)

Product data arrives from partners in different shapes; shoppers expect fast, relevant search. Node.js connectors read partner feed files from S3 and publish them to Kafka, a Python worker normalises and enriches every record, an indexer writes Elasticsearch, and a TypeScript search service answers with synonyms, popularity boosting and facets over REST and gRPC. MongoDB (Amazon DocumentDB in the cloud) holds connector configs and run history. ArgoCD deploys everything from this repository.

**Headline:** `scripts/run-connector.sh partner-a` ingests 20,000 products and makes them searchable in about 10 to 15 seconds locally; Kafka lag is followed to zero and a synonym + facet + boost query returns the expected top hit. Relevance on 10 judged queries: recall at 5 = 1.00.

```mermaid
flowchart LR
  S3[(Feed files<br/>S3 / s3mock)] --> CN[Connectors<br/>Node, Fastify]
  CN -- feed.raw --> K[(Kafka)]
  K --> WK[Enrichment worker<br/>Python]
  WK -- feed.enriched --> K
  K --> IX[Indexer<br/>Node]
  IX --> ES[(Elasticsearch<br/>synonyms, facets)]
  CN <--> MG[(MongoDB / DocumentDB<br/>connectors, runs)]
  IX --> MG
  U[Client] -- REST /search, gRPC Search.Query --> SR[Search service<br/>Fastify, gRPC]
  SR --> ES
  CN & IX & SR & WK -. OTLP .-> OT[OTel Collector]
  CN & IX & SR & WK & OT -. metrics .-> PR[Prometheus] --> GF[Grafana]
  PR --> AM[Alertmanager] -- page --> CN
  AC[ArgoCD app of apps] --> SR & PR & GF
```

| Area | Used for |
|---|---|
| TypeScript on Node.js 20 | `connectors/`, `indexer/`, `search/`, shared code in `common/` (one image `tsis-node`) |
| Fastify, OpenAPI, gRPC | REST `GET /search` (Swagger UI at `/docs`), `GET /runs`, `/healthz`, `/metrics`; gRPC `Search.Query` (`proto/search.proto`) |
| Python 3.12 | `worker/`: normalise, categorise and score records (confluent-kafka) |
| Kafka | topics `feed.raw` and `feed.enriched`, consumer groups `enricher` and `indexer`, lag exported as a metric |
| Elasticsearch | `products` index, custom analyzers, search-time synonym graph (`indexer/synonyms.txt`), `function_score` popularity boost, facets |
| MongoDB / DocumentDB | connector configs (field mapping per partner) and run history |
| Kubernetes, Helm, ArgoCD | `charts/tsis` (platform), `gitops/` (app of apps: platform, Prometheus, Grafana, alert and dashboard config) on kind and EKS |
| OpenTelemetry, Prometheus, Grafana, Alertmanager | traces to the Collector (span metrics to Prometheus), alert rules, mock pager, on-call runbooks in `runbooks/` |
| Terraform on AWS | `infra/`: VPC without NAT, EKS (one t3.large), ECR, DocumentDB, S3, Secrets Manager, IRSA |
| CI | GitHub Actions: tsc, Vitest, Testcontainers, pytest, lint, Trivy gate, Compose end to end |

## Quickstart (local)

Needs Docker Desktop and Git Bash; Node, Python and the other tools run in containers.

```bash
scripts/dev-up.sh                    # Compose stack, feeds into s3mock, connector configs
scripts/run-connector.sh partner-a   # 20,000 products, lag followed until searchable
curl "localhost:18110/search?q=tv&category=tv&size=3"
python tests/relevance/recall.py http://localhost:18110
scripts/drill.sh                     # on-call drill: stop the indexer, alert, page, restore
scripts/test-all.sh                  # every test layer
scripts/kind.sh                      # kind + ArgoCD app of apps from GitHub, run and drill on Kubernetes
scripts/dev-down.sh
```

Local URLs: search `http://localhost:18110` (OpenAPI `/docs`), connectors `http://localhost:18111/runs`, Grafana `http://localhost:13110/d/tsis`, Prometheus `http://localhost:19110`, Alertmanager `http://localhost:19111`.

## Cloud (AWS)

```bash
scripts/deploy.sh                          # Terraform, images to ECR, ArgoCD, feeds to S3 (profile: deployer)
scripts/capture-proof.sh phase2-cloud      # the demo story against EKS
scripts/destroy.sh && scripts/verify-destroyed.sh
```

## Proof and write-up

- [`proof/README.md`](proof/README.md): every artifact with what it shows.
- [`docs/PORTFOLIO.md`](docs/PORTFOLIO.md): problem, architecture, what was hard, cost, how to reproduce.
- [`docs/DECISIONS.md`](docs/DECISIONS.md), [`docs/AI_USAGE.md`](docs/AI_USAGE.md), [`PROGRESS.md`](PROGRESS.md).
