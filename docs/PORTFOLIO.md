# TypeScript Integration and Search Platform

**Role it demonstrates:** senior backend engineer on TypeScript and Node.js, building data integration and search: Kafka pipelines, Elasticsearch relevance, MongoDB, gRPC, a Python worker, Kubernetes with GitOps, Terraform on AWS, and on-call operations.

## The problem

A catalogue receives product data from many partners, each in its own shape (JSON lines with prices in cents, CSV with price strings and other field names). Shoppers expect search to be fast and relevant: "tv" should find televisions, "couch" should find sofas, popular products should rank first, and facets should show what is there. New feed data should become searchable within a minute, and when the pipeline stalls someone should be paged with a runbook that works.

## What was built

- **Connectors (Node.js, TypeScript, Fastify).** A connector config in MongoDB names the feed file in S3, its format and a field mapping. `POST /connectors/:partner/runs` streams the file from S3, maps every record to one raw shape and publishes it to the Kafka topic `feed.raw`, recording the run (count, publish time, completion) in MongoDB. The same service exports Kafka consumer lag for the pipeline and is the mock pager that Alertmanager calls.
- **Enrichment worker (Python 3.12).** Consumer group `enricher`: normalises titles, brands and prices (cents or "$1,299.00"), assigns a category from keywords with the partner's hint as fallback, computes a 0 to 100 popularity score from rating and review volume, and publishes to `feed.enriched`.
- **Indexer (Node.js).** Consumer group `indexer`: bulk-writes Elasticsearch and counts progress per run; a run is `complete` when the indexed count reaches the published count.
- **Search service (Node.js, Fastify and gRPC).** `GET /search?q=&category=` (OpenAPI at `/docs`) and gRPC `Search.Query` share one query: multi-field match (title, brand, description) with a search-time synonym graph, a `function_score` popularity boost, and category and brand facets (the category filter is a `post_filter`, so facet counts stay complete).
- **Platform.** One Helm chart (Kafka in KRaft mode, Elasticsearch, the services, the OpenTelemetry Collector; MongoDB and an S3 stand-in only on kind) and an ArgoCD app of apps that also installs Prometheus with Alertmanager, Grafana, and the alert rules and dashboard. On AWS, Terraform creates the VPC (no NAT gateway), EKS, ECR, DocumentDB, the feed bucket, the Secrets Manager entry with the DocumentDB URI and the IRSA role; the services read S3 and the secret with no AWS keys.

```mermaid
flowchart LR
  S3[(S3 feed files)] --> CN[Connectors<br/>Node, Fastify]
  CN -- feed.raw --> K[(Kafka)]
  K --> WK[Enrichment worker<br/>Python]
  WK -- feed.enriched --> K
  K --> IX[Indexer<br/>Node]
  IX --> ES[(Elasticsearch)]
  CN <--> DB[(DocumentDB<br/>connectors, runs)]
  IX --> DB
  SM[Secrets Manager] -. IRSA .-> CN & IX
  U[Client] -- REST, gRPC --> LB[Load balancer] --> SR[Search service]
  SR --> ES
  CN & IX & SR & WK -. OTLP .-> OT[OTel Collector]
  CN & IX & SR & WK & OT -. metrics .-> PR[Prometheus] --> GF[Grafana]
  PR --> AM[Alertmanager] -- page --> CN
  GH[GitHub] --> AC[ArgoCD] --> SR & PR & GF
```

## Results

| | Local (Compose) | kind + ArgoCD | AWS (EKS, DocumentDB, S3) |
|---|---|---|---|
| 20,000 products: published | 3.4 s | 8.8 s | 10.4 s |
| 20,000 products: searchable (run start to complete) | **6.7 s** | 20.7 s | **17.3 s** |
| Expected top hit for `tv` in category `tv` (synonym, facet, boost) | yes | yes | yes |
| Index document count = run count | 20,000 = 20,000 | not measured | 20,000 = 20,000 |
| Recall at 5, 10 judged queries | 1.00 | not measured | 1.00 |
| On-call drill: alert fired, paged, restored, resolved | 105 s (Compose restart) | 119 s (ArgoCD sync) | 94 s (ArgoCD sync) |

Tests: tsc and 6 Vitest unit tests, 3 Testcontainers integration tests (F1 connector with Kafka, MongoDB and S3; F3 indexer with Kafka, Elasticsearch and MongoDB; F4 search with Elasticsearch and gRPC), 4 pytest tests including the worker against a real Kafka, the relevance set, helm lint, terraform validate and a Trivy gate. The same layers run in GitHub Actions on every push, with a Compose end-to-end job that ingests the 20,000 products and checks recall.

## Stack to requirement

| Requirement in the target roles | Where it is shown |
|---|---|
| TypeScript and Node.js services | `connectors/`, `indexer/`, `search/`; [Vitest](../proof/phase1-local/logs/vitest.txt) |
| Elasticsearch: analyzers, synonyms, facets, boosting | `indexer/src/products-index.ts`, `search/src/query.ts`; [query and analyzer](../proof/phase2-cloud/logs/cloud-es-query.txt) |
| Search relevance measurement | `tests/relevance/`; [recall at 5](../proof/phase2-cloud/logs/cloud-recall.txt) |
| Kafka pipelines | `feed.raw` and `feed.enriched`, two consumer groups; [lag to zero](../proof/phase2-cloud/logs/cloud-run.txt) |
| MongoDB | connector configs and runs on Amazon DocumentDB; [run history](../proof/phase2-cloud/logs/cloud-mongo-runs.txt) |
| gRPC | `proto/search.proto`; [call through the public load balancer](../proof/phase2-cloud/logs/cloud-grpc-call.txt) |
| Python worker | `worker/`; [pytest](../proof/phase1-local/logs/pytest.txt) |
| Kubernetes, Helm, GitOps with ArgoCD | `charts/tsis`, `gitops/` |
| Terraform on AWS | `infra/`; [resources](../proof/phase2-cloud/resources.txt) |
| OpenTelemetry, Prometheus, Grafana, alerting | [trace of one search](../proof/phase2-cloud/logs/cloud-otel-trace.txt), [Prometheus](../proof/phase2-cloud/logs/cloud-prometheus.txt) |
| On-call practice, runbooks, CI/CD, image scanning | `runbooks/indexer-lag.md`; [drill on EKS](../proof/phase2-cloud/logs/cloud-oncall-drill.txt); `.github/workflows/ci.yml` |

## Screenshots

ArgoCD on EKS, every application Synced and Healthy:

![ArgoCD applications on EKS](../proof/phase2-cloud/screenshots/cloud-01-argocd.png)

The platform application's resources on EKS (Kafka, Elasticsearch, the four services, the Collector; DocumentDB and S3 are outside the cluster):

![ArgoCD tree of the platform app](../proof/phase2-cloud/screenshots/cloud-04-argocd-tsis.png)

Grafana on EKS during the 20,000-product run and the drill: lag per consumer group, throughput of each stage, search latency, span rate per service:

![Grafana on EKS](../proof/phase2-cloud/screenshots/cloud-02-grafana.png)

OpenAPI of the search API on the public load balancer:

![OpenAPI](../proof/phase2-cloud/screenshots/cloud-03-openapi.png)

GitHub Actions on `main`:

![CI](../proof/phase1-local/screenshots/05-ci.png)

## What was hard

- **Two Kafka clients, one wire format.** The Python worker first produced lz4-compressed batches; kafkajs in the indexer cannot decode lz4 and its consumer crashed while the health check stayed green, so nothing was indexed. The worker now uses gzip, and a consumer crash that kafkajs will not retry ends the process so Kubernetes restarts it.
- **DocumentDB is not MongoDB.** The driver needed the RDS CA bundle readable by the non-root user and `authMechanism=SCRAM-SHA-1`, because driver 7 negotiates SCRAM-SHA-256, which DocumentDB 5.0 rejects. Both showed up only on the first EKS deploy, and both were fixed in code and redeployed through ArgoCD.
- **Node 20 and current libraries.** The newest OpenTelemetry SDK and Testcontainers releases require Node 22, so the versions are pinned to the last lines that support Node 20. The Trivy gate then flagged a critical CVE in the MongoDB driver 6.x (fixed by moving to 7.10) and in npm inside the base image (removed from the runtime image).
- **An alert that pages for the right reason.** A plain lag threshold also fires during a healthy bulk run. The paging rule is "records waiting and nothing indexed for 30 s", which stays quiet during a 20,000-record run and fires when the indexer stops.
- **GitOps and the drill.** The platform app keeps `selfHeal` off on purpose: the drill's scale-down shows as OutOfSync, and the runbook's restore step is `argocd app sync tsis --resource apps:Deployment:indexer`, putting Git's desired state back.

## Cost

The AWS stack was up for 55 minutes (13:49 to 14:44 UTC, apply to destroy): EKS control plane, one t3.large node, one DocumentDB db.t3.medium instance, a classic load balancer, a 30 GB gp3 volume, ECR, S3 and one secret. Estimated **0.40 to 0.60 USD**. Everything was destroyed and checked with `scripts/verify-destroyed.sh` ([output](../proof/phase3-destroy/verify-destroyed.txt)).

## How to reproduce

```bash
scripts/dev-up.sh && scripts/run-connector.sh partner-a      # local, Docker only
scripts/test-all.sh                                         # every test layer
scripts/kind.sh                                             # kind + ArgoCD from GitHub
scripts/deploy.sh && scripts/capture-proof.sh phase2-cloud  # AWS (profile deployer, ap-southeast-2)
scripts/destroy.sh && scripts/verify-destroyed.sh
```
