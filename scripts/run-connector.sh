#!/usr/bin/env bash
# Headline: run a connector, follow Kafka lag every 2 s until every record is enriched and indexed,
# then run a synonym + facet + boost query.   scripts/run-connector.sh partner-a [connectors url] [search url]
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
PARTNER="${1:-partner-a}"; C="${2:-$CONNECTORS_URL}"; S="${3:-$SEARCH_URL}"
run="$(curl -sf -X POST "$C/connectors/$PARTNER/runs")"
id="$(echo "$run" | json "d['_id']")"
echo "# $(date -u +%FT%TZ) connector run $id for $PARTNER"
printf '%-7s %-10s %10s %14s %13s %10s\n' time status published enricher_lag indexer_lag indexed
start=$(date +%s)
while :; do
  r="$(curl -sf "$C/runs/$id")"; lag="$(curl -sf "$C/lag")"
  t=$(( $(date +%s) - start ))
  read -r status count indexed <<<"$(echo "$r" | json "f\"{d['status']} {d['count']} {d['indexed']}\"")"
  read -r el il <<<"$(echo "$lag" | json "' '.join(str(g['lag']) for g in d)")"
  printf '%-7s %-10s %10s %14s %13s %10s\n' "+${t}s" "$status" "$count" "$el" "$il" "$indexed"
  [ "$status" = complete ] && [ "$il" = 0 ] && break
  [ "$status" = failed ] && { echo "run failed: $r"; exit 1; }
  [ "$t" -gt 300 ] && { echo "run did not complete in 300 s"; exit 1; }
  sleep 2
done
echo
echo "$r" | json "f\"run {d['_id']}: {d['count']} records, published in {d['publish_ms']/1000:.1f} s, searchable after {d['duration_ms']/1000:.1f} s (started {d['started_at']}, complete {d['completed_at']})\""
secs="$(echo "$r" | json "d['duration_ms']/1000")"
python -c "import sys; print('within a minute: ' + ('yes' if float(sys.argv[1]) <= 60 else 'NO'))" "$secs"
if [ "$PARTNER" = partner-a ]; then
  echo; echo "# GET /search?q=tv&category=tv&size=3   (synonym tv -> television, category facet filter, popularity boost)"
  res="$(curl -sf "$S/search?q=tv&category=tv&size=3")"
  echo "$res" | python -m json.tool
  top="$(echo "$res" | json "d['hits'][0]['id']")"
  [ "$top" = "partner-a:A-HERO-01" ] && echo "expected top hit partner-a:A-HERO-01: yes" || { echo "expected top hit partner-a:A-HERO-01: NO (got $top)"; exit 1; }
fi
