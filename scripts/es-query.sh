#!/usr/bin/env bash
# Elasticsearch proof: analyzer with synonyms, the search DSL the service sends, its result, and the
# index count against the run count.   scripts/es-query.sh <es url> <connectors url>
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
ES="$1"; C="$2"
echo "# $(date -u +%FT%TZ) index products"
curl -s "$ES" | json "f\"Elasticsearch {d['version']['number']}, cluster {d['cluster_name']}\""
echo; echo "# search analyzer: 'tv' and 'coffee machine' expand through the synonym file"
for text in tv "coffee machine"; do
  curl -s -H 'content-type: application/json' "$ES/products/_analyze" -d "{\"analyzer\":\"product_search\",\"text\":\"$text\"}" |
    json "'$text -> ' + ', '.join(sorted({t['token'] for t in d['tokens']}))"
done
echo; echo "# query DSL built by search/src/query.ts for GET /search?q=tv&category=tv&size=3"
dsl='{"size":3,"track_total_hits":true,"query":{"function_score":{"query":{"multi_match":{"query":"tv","fields":["title^3","brand.text^2","description"],"operator":"and"}},"functions":[{"field_value_factor":{"field":"popularity","factor":0.01,"modifier":"square","missing":1}}],"boost_mode":"multiply"}},"post_filter":{"term":{"category":"tv"}},"aggs":{"category":{"terms":{"field":"category","size":20}},"brand":{"terms":{"field":"brand","size":10}}}}'
echo "$dsl" | python -m json.tool
echo; echo "# response"
curl -s -H 'content-type: application/json' "$ES/products/_search" -d "$dsl" | python -c "import json,sys
d=json.load(sys.stdin)
print(f\"{d['hits']['total']['value']} hits in {d['took']} ms\")
for h in d['hits']['hits']: s=h['_source']; print(f\"  {h['_score']:7.3f}  {h['_id']:<22} {s['title']:<40} {s['category']:<6} popularity {s['popularity']}\")
print('category facet:', {b['key']: b['doc_count'] for b in d['aggregations']['category']['buckets']})
print('brand facet:   ', {b['key']: b['doc_count'] for b in d['aggregations']['brand']['buckets']})"
echo; echo "# index document count = run count (latest partner-a run)"
run="$(curl -s "$C/runs?limit=20" | python -c "import json,sys; print(json.dumps(next(r for r in json.load(sys.stdin) if r['partner']=='partner-a' and r['status']=='complete')))")"
id="$(echo "$run" | json "d['_id']")"
n="$(curl -s -H 'content-type: application/json' "$ES/products/_count" -d "{\"query\":{\"term\":{\"run_id\":\"$id\"}}}" | json "d['count']")"
echo "run $id: count $(echo "$run" | json "d['count']"), documents in the index with this run_id: $n"
echo "documents in the index (all partners): $(curl -s "$ES/products/_count" | json "d['count']")"
