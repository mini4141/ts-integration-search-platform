"""Recall at 5 over the judged queries, through the search REST API.
   python tests/relevance/recall.py <search url> [min recall, default 0.8]"""
import json
import pathlib
import sys
import urllib.parse
import urllib.request

url = sys.argv[1].rstrip("/")
minimum = float(sys.argv[2]) if len(sys.argv) > 2 else 0.8
judgments = json.loads((pathlib.Path(__file__).parent / "judgments.json").read_text())
total = 0.0
print(f"{'query':<22} {'category':<9} {'recall@5':>8}  top 5")
for j in judgments:
    params = {"q": j["q"], "size": 5, **({"category": j["category"]} if j.get("category") else {})}
    with urllib.request.urlopen(f"{url}/search?{urllib.parse.urlencode(params)}") as r:
        hits = [h["id"] for h in json.load(r)["hits"]]
    found = [rel for rel in j["relevant"] if rel in hits]
    recall = len(found) / len(j["relevant"])
    total += recall
    shown = ", ".join(("*" if h in j["relevant"] else "") + h.split(":")[1] for h in hits)
    print(f"{j['q']:<22} {j.get('category', ''):<9} {recall:>8.2f}  {shown}")
mean = total / len(judgments)
print(f"\nmean recall@5 over {len(judgments)} judged queries: {mean:.2f}  (* = judged relevant; threshold {minimum})")
sys.exit(0 if mean >= minimum else 1)
