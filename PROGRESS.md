# PROGRESS

Cloud window start: 2026-12-13T13:49:11Z (scripts/deploy.sh, AWS ap-southeast-2, profile deployer). Hard limit 2 h: destroy by 2026-12-13T15:49:11Z at the latest.

Disk check (2026-12-13): after cleanup and compaction, free 40.67 GB vs baseline 42 GB, Docker at baseline: passed.

## Baseline (2026-12-13, before any build)

- Free space on C: 42 GB (`df -BG`).
- Docker: 3 images 2.842 GB (pgvector/pgvector:pg17, alpine/ollama:0.33.2, timescale/timescaledb), 3 containers (casebook-embeddings, casebook-vector-db, roblox-trend-analytics-postgres-1), 10 volumes, networks bridge, casebook_default, host, kind, none, roblox-trend-analytics_default, build cache 0 B, no kind clusters.
- Docker WSL disk `docker_data.vhdx`: 8.24 GB (measured right after the first pnpm resolve, so the true baseline is at most this).
- Caches: npm-cache 2,100 MB, pip cache 147 MB, Terraform plugin cache 1,768 MB, pnpm (host) 4,364 MB, Trivy (`%LOCALAPPDATA%\trivy`) 3,201 MB.
- Project-owned Docker resources carry the label `project=ts-integration-search-platform` or the compose project name `tsis`.

## Phase 0: scaffold

- [x] Repo layout from SPECS §4
- [x] README.md, PROGRESS.md, docs/DECISIONS.md, .gitignore, .gitattributes, .env.example
- [x] CI workflow

## Coverage matrix (SPECS §2)

- [x] TypeScript and Node.js services
- [x] Elasticsearch indexing and search (analyzers, facets, boosts)
- [x] Search relevance measurement
- [x] Apache Kafka pipelines
- [x] MongoDB
- [x] gRPC
- [x] Python worker
- [x] Kubernetes, Helm
- [x] GitOps with ArgoCD
- [x] Terraform on AWS
- [x] OpenTelemetry, Prometheus, Grafana, alerting
- [x] On-call practice and runbooks, CI/CD, image scanning

## Phase 1: local (SPECS §9)

- [x] `tests/`: Vitest, pytest, integration, relevance
- [x] `logs/`: Kafka lag, ES query, recall, drill
- [x] `screenshots/01-argocd.png`, `02-grafana.png`
- [x] `scripts/test-all.sh` green
- [x] CI green on `main`

## Phase 2: cloud (SPECS §10)

- [x] `screenshots/01-cloud-argocd.png`, `02-cloud-grafana.png`
- [x] `logs/cloud-run.txt`, `resources.txt`

## Phase 3: destroy (SPECS §11)

- [x] `destroy.sh` deletes ArgoCD apps and LoadBalancers, empties S3 and ECR, runs `terraform destroy`
- [x] `verify-destroyed.sh` exit 0, output in `proof/phase3-destroy/`

## Phase 4: write-up

- [x] `docs/PORTFOLIO.md`
- [x] `README.md` current
