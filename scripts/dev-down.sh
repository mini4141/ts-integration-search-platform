#!/usr/bin/env bash
# Stop the local stack and remove its volumes.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
docker compose down -v --remove-orphans
