# Proof index

Every artifact was captured by a script (`scripts/capture-proof.sh`, `scripts/test-all.sh`, `scripts/kind.sh`, `scripts/cloud-resources.sh`, `scripts/verify-destroyed.sh`). Account IDs, the deployer IP and passwords are redacted.

## phase1-local

- [`screenshots/01-argocd.png`](phase1-local/screenshots/01-argocd.png): ArgoCD on kind: root app of apps, platform, Prometheus, Grafana and alert config all Synced and Healthy
- [`screenshots/04-argocd-tsis.png`](phase1-local/screenshots/04-argocd-tsis.png): ArgoCD tree of the platform app: Kafka, Elasticsearch, MongoDB, s3mock, the four services, OTel Collector
- [`screenshots/02-grafana.png`](phase1-local/screenshots/02-grafana.png): Grafana: Kafka lag by group, pipeline throughput (published, enriched, indexed), search latency, span rate
- [`screenshots/03-openapi.png`](phase1-local/screenshots/03-openapi.png): OpenAPI (Swagger UI) of the Fastify search API
- [`logs/kafka-lag.txt`](phase1-local/logs/kafka-lag.txt): Headline: 20,000 products published, enriched, indexed; Kafka lag every 2 s to zero; synonym + facet + boost top hit
- [`logs/es-query.txt`](phase1-local/logs/es-query.txt): Elasticsearch: synonym analyzer, the function_score query with post_filter facets, index count = run count
- [`logs/recall.txt`](phase1-local/logs/recall.txt): Relevance: 10 judged queries, recall at 5
- [`logs/mongo-runs.txt`](phase1-local/logs/mongo-runs.txt): MongoDB: connector configs (field mappings per partner) and run history with counts and durations
- [`logs/grpc-call.txt`](phase1-local/logs/grpc-call.txt): gRPC Search.Query next to REST GET /search, and the OpenAPI document
- [`logs/otel-trace.txt`](phase1-local/logs/otel-trace.txt): OpenTelemetry: one search request traced (HTTP server span, Elasticsearch client span); span metrics in Prometheus
- [`logs/oncall-drill.txt`](phase1-local/logs/oncall-drill.txt): On-call drill (Compose): indexer stopped, alert fires and pages, runbook restores, lag 0, alert resolved
- [`logs/prometheus.txt`](phase1-local/logs/prometheus.txt): Prometheus: lag, pipeline counters, enriched per category, pages, bulk latency, alert rule health
- [`logs/kind-argocd.txt`](phase1-local/logs/kind-argocd.txt): kind: ArgoCD installs everything from GitHub, feeds into s3mock, headline run on Kubernetes
- [`logs/kind-oncall-drill.txt`](phase1-local/logs/kind-oncall-drill.txt): On-call drill on kind: indexer scaled to 0, page, restored by an ArgoCD sync (GitOps), alert resolved
- [`logs/vitest.txt`](phase1-local/logs/vitest.txt): tsc and Vitest unit tests
- [`logs/pytest.txt`](phase1-local/logs/pytest.txt): pytest: enrichment unit tests and the worker against a real Kafka (Testcontainers)
- [`logs/helm-lint.txt`](phase1-local/logs/helm-lint.txt): helm lint: platform chart (kind and EKS values) and the app-of-apps chart
- [`tests/integration.txt`](phase1-local/tests/integration.txt): Testcontainers integration: F1 connector (Kafka, MongoDB, S3), F3 indexer (Kafka, ES, MongoDB), F4 search (ES, gRPC)
- [`tests/trivy.txt`](phase1-local/tests/trivy.txt): Trivy gate on both images: no fixable CRITICAL vulnerability
- [`tests/terraform-validate.txt`](phase1-local/tests/terraform-validate.txt): terraform fmt and validate
- [`tests/vitest-junit.xml`](phase1-local/tests/vitest-junit.xml): Vitest JUnit report
- [`tests/integration-junit.xml`](phase1-local/tests/integration-junit.xml): Integration JUnit report
- [`tests/pytest-junit.xml`](phase1-local/tests/pytest-junit.xml): pytest JUnit report
- [`screenshots/05-ci.png`](phase1-local/screenshots/05-ci.png): GitHub Actions on main: TypeScript and Testcontainers, pytest, lint, images with Trivy and Compose e2e all green (missing)

## phase2-cloud

- [`screenshots/cloud-01-argocd.png`](phase2-cloud/screenshots/cloud-01-argocd.png): ArgoCD on EKS: every application Synced and Healthy (missing)
- [`screenshots/cloud-04-argocd-tsis.png`](phase2-cloud/screenshots/cloud-04-argocd-tsis.png): ArgoCD tree of the platform app on EKS (no MongoDB or s3mock: DocumentDB and S3 instead) (missing)
- [`screenshots/cloud-02-grafana.png`](phase2-cloud/screenshots/cloud-02-grafana.png): Grafana on EKS: the cloud run's lag drain and throughput (missing)
- [`screenshots/cloud-03-openapi.png`](phase2-cloud/screenshots/cloud-03-openapi.png): OpenAPI of the search API on the public load balancer (missing)
- [`logs/cloud-run.txt`](phase2-cloud/logs/cloud-run.txt): Headline on EKS: 20,000 products from S3 through Kafka to Elasticsearch, lag to zero, expected top hit (missing)
- [`logs/cloud-es-query.txt`](phase2-cloud/logs/cloud-es-query.txt): Elasticsearch on EKS: analyzer, query, facets, index count = run count (missing)
- [`logs/cloud-recall.txt`](phase2-cloud/logs/cloud-recall.txt): Relevance on EKS: recall at 5 over the public endpoint (missing)
- [`logs/cloud-mongo-runs.txt`](phase2-cloud/logs/cloud-mongo-runs.txt): Amazon DocumentDB: connector configs and run history (URI from Secrets Manager through IRSA) (missing)
- [`logs/cloud-grpc-call.txt`](phase2-cloud/logs/cloud-grpc-call.txt): gRPC Search.Query in the cluster and through the public load balancer (missing)
- [`logs/cloud-otel-trace.txt`](phase2-cloud/logs/cloud-otel-trace.txt): OpenTelemetry trace of one search request on EKS (missing)
- [`logs/cloud-oncall-drill.txt`](phase2-cloud/logs/cloud-oncall-drill.txt): On-call drill on EKS: alert, page, ArgoCD sync restores the indexer, alert resolved (missing)
- [`logs/cloud-prometheus.txt`](phase2-cloud/logs/cloud-prometheus.txt): Prometheus on EKS: pipeline metrics and alert rules (missing)
- [`resources.txt`](phase2-cloud/resources.txt): Terraform state and describe calls: VPC, EKS, ECR, DocumentDB, Secrets Manager, S3, IRSA, CLB, no NAT (missing)

## phase3-destroy

- [`destroy.txt`](phase3-destroy/destroy.txt): Output of scripts/destroy.sh (missing)
- [`verify-destroyed.txt`](phase3-destroy/verify-destroyed.txt): After destroy: no EKS, EC2, EBS, load balancer, DocumentDB, secret, ECR, S3 or VPC left (missing)
