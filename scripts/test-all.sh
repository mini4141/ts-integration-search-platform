#!/usr/bin/env bash
# Every local test layer; exits non-zero on any failure. Reports go to proof/phase1-local/tests/.
#   typecheck + Vitest unit, Testcontainers integration (Kafka, Elasticsearch, MongoDB, s3mock), pytest
#   (unit + Kafka), relevance (needs the local stack with partner-a indexed), helm lint, terraform validate, Trivy gate
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
OUT="${TEST_OUT:-$ROOT/proof/phase1-local/tests}"
mkdir -p "$OUT"
fail=0
run() { # name, command...   output to $OUT/<name>.txt
  local name="$1"; shift
  log "== $name"
  if "$@" > "$OUT/$name.txt" 2>&1; then log "   ok"; else log "   FAILED (see $OUT/$name.txt)"; tail -25 "$OUT/$name.txt"; fail=1; fi
}
quiet_sdk() { grep -vE 'NodeVersionSupportWarning|node >=22|upgrade to node|a\.co/|trace-warnings|bug fixes, and|versions published after|AWS services' || true; }
vitest_unit() {
  node_run -e OTEL_SDK_DISABLED=true -v "$(winpath "$OUT"):/out" "$NODE_IMAGE" sh -c "$(pnpm_cmd 'node_modules/.bin/tsc -p tsconfig.json --noEmit && echo "tsc: no type errors" && node_modules/.bin/vitest run --project unit --reporter verbose --reporter junit --outputFile.junit=/out/vitest-junit.xml')"
}
vitest_integration() {
  set -o pipefail
  node_run -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal \
    -e TESTCONTAINERS_RYUK_DISABLED=true -e OTEL_SDK_DISABLED=true -e KAFKAJS_NO_PARTITIONER_WARNING=1 -v "$(winpath "$OUT"):/out" "$NODE_IMAGE" \
    sh -c "$(pnpm_cmd 'node_modules/.bin/vitest run --project integration --reporter verbose --reporter junit --outputFile.junit=/out/integration-junit.xml')" 2>&1 | quiet_sdk
}
pytest_layer() {
  docker build -q --label "$LABEL" --build-arg DEV=1 -t tsis-worker:dev worker >/dev/null
  docker run --rm --label "$LABEL" --user root -v /var/run/docker.sock:/var/run/docker.sock --add-host host.docker.internal:host-gateway \
    -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -e TESTCONTAINERS_RYUK_DISABLED=true -e OTEL_SDK_DISABLED=true \
    -v "$(winpath "$OUT"):/out" tsis-worker:dev python -m pytest -v -p no:cacheprovider --junitxml=/out/pytest-junit.xml
}
relevance() {
  local n; n="$(curl -sf "$SEARCH_URL/search?q=&size=1" | json "d['total']")"
  [ "$n" -ge 20000 ] || bash scripts/run-connector.sh partner-a >/dev/null
  python tests/relevance/recall.py "$SEARCH_URL" 0.8
}
helm_lint() {
  helm lint charts/tsis
  helm lint charts/tsis --set mongodb.internal=false --set mongodb.secretId=x --set s3.internal=false --set image.registry=r \
    --set search.serviceType=LoadBalancer --set serviceAccount.roleArn=arn
  helm lint gitops
}
tf_validate() {
  terraform fmt -check -recursive infra
  terraform -chdir=infra init -backend=false -input=false >/dev/null
  terraform -chdir=infra validate
}
trivy_gate() { # fails on fixable CRITICAL vulnerabilities in either image
  docker compose build -q connectors worker
  for img in tsis-node:local tsis-worker:local; do
    trivy image --cache-dir "$(winpath "$ROOT/.local/trivy")" --scanners vuln --severity CRITICAL,HIGH --ignore-unfixed --exit-code 0 --format table -q "$img" | grep -E '^(tsis|Total)|Total:' || true
    trivy image --cache-dir "$(winpath "$ROOT/.local/trivy")" --scanners vuln --severity CRITICAL --ignore-unfixed --exit-code 1 -q "$img" >/dev/null
    echo "$img: gate passed (no fixable CRITICAL)"
  done
}

run vitest vitest_unit
run integration vitest_integration
run pytest pytest_layer
run recall relevance
run helm-lint helm_lint
run terraform-validate tf_validate
run trivy trivy_gate
[ "$fail" = 0 ] && log "all layers green" || log "some layers failed"
exit "$fail"
