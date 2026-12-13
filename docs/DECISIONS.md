# Decisions

One line each: date, decision, reason.

- 2026-12-13: AWS profile is the shared `deployer` (CLAUDE.md first named a per-project profile); the operations guide uses one shared profile for all AWS projects.
- 2026-12-13: The AWS account is now on the paid plan: t3.large passes an EC2 dry run and `CreateDBCluster` is authorised (probe with a non-existent subnet group, nothing created). So the spec sizes are used as written: one t3.large EKS node and DocumentDB db.t3.medium. The Free Tier swaps of earlier AWS projects (m7i-flex.large, MongoDB pod) are not needed.
- 2026-12-13: Node 20 (spec) pins: OpenTelemetry sdk-node 0.223.x and auto-instrumentations 0.81.x, Testcontainers 11.14, Vitest 3.2, TypeScript 5.9. Newer releases of these require Node 22.
- 2026-12-13: Node, pnpm, Python, Playwright and the ArgoCD CLI run in containers (official images); nothing is installed on the host. The pnpm store and `node_modules` live in labelled Docker volumes (`tsis-pnpm-store`, `tsis-node-modules`), removed at cleanup.
- 2026-12-13: One TypeScript project (one `package.json`, one lockfile, one image `tsis-node`) holds the connectors, indexer and search service; each runs with its own entry point. Shared code is in `common/`.
