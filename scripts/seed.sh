#!/usr/bin/env bash
# Demo data: feed files into the feed bucket and the two connector configs into MongoDB.
#   scripts/seed.sh [connectors url]      local: uploads to s3mock through the Compose network
#   UPLOAD=aws FEED_BUCKET=... scripts/seed.sh <connectors url>    cloud: aws s3 cp
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
URL="${1:-$CONNECTORS_URL}"
bash scripts/gen-feeds.sh >/dev/null
case "${UPLOAD:-compose}" in
  compose)
    for f in partner-a.jsonl partner-b.csv; do
      docker compose run --rm --no-deps -T -v "$(winpath "$ROOT/feeds"):/feeds:ro" connectors node dist/connectors/src/upload-feed.js "/feeds/$f" "$f"
    done ;;
  aws) # the bucket comes from the deploy's outputs, not from .env (which names the local bucket)
    bucket="$(grep '^FEED_BUCKET=' .local/cloud.env | cut -d= -f2 | tr -d '\r')"
    for f in partner-a.jsonl partner-b.csv; do aws s3 cp --only-show-errors "feeds/$f" "s3://$bucket/$f"; echo "uploaded $f to s3://<feed-bucket>/$f"; done ;;
  none) ;;
esac
put() { curl -sf -X PUT "$URL/connectors/$1" -H 'content-type: application/json' -d "$2" >/dev/null && echo "connector $1 registered"; }
put partner-a '{"schedule":"hourly","source":{"key":"partner-a.jsonl","format":"jsonl"},
  "mapping":{"sku":"sku","title":"name","brand":"brand","description":"desc","price_cents":"price_cents","rating":"stars","reviews":"review_count","category_hint":"dept"}}'
put partner-b '{"schedule":"daily","source":{"key":"partner-b.csv","format":"csv"},
  "mapping":{"sku":"product_id","title":"title","brand":"maker","price":"price","rating":"rating","reviews":"reviews","category_hint":"category_hint"}}'
