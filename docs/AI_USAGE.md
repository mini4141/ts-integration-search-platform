# AI usage

- The code, configuration, tests and scripts were written with Claude Code (an AI coding agent) working from `CLAUDE.md` and `SPECS.md`, on a Windows PC with Docker.
- Every claim in the proof was produced by running the code: `scripts/test-all.sh` (tsc, Vitest, Testcontainers, pytest, relevance, helm lint, terraform validate, Trivy), `scripts/capture-proof.sh`, `scripts/kind.sh`, and the GitHub Actions run on `main`.
- Failures found by running, not by reading, and fixed: the Python worker's lz4 compression that kafkajs cannot decode (the indexer crashed while its health check stayed green, so a consumer crash now ends the process), Node 20 incompatible releases of OpenTelemetry and Testcontainers, a critical CVE in the MongoDB driver 6.x and in the base image (driver 7.10, patched Debian packages, npm removed from the runtime image), Helm flow-style YAML, and the Collector's JSON log format when extracting a trace.
- Decisions and swaps are listed with their reasons in `docs/DECISIONS.md`.
