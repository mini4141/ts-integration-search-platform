#!/usr/bin/env bash
# Generate the demo feed files into feeds/ (deterministic; gitignored).
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
mkdir -p feeds
[ -s feeds/partner-a.jsonl ] || docker run --rm tsis-node:local node dist/connectors/src/gen-feed.js partner-a 20000 > feeds/partner-a.jsonl
[ -s feeds/partner-b.csv ] || docker run --rm tsis-node:local node dist/connectors/src/gen-feed.js partner-b 5000 > feeds/partner-b.csv
wc -l feeds/partner-a.jsonl feeds/partner-b.csv
