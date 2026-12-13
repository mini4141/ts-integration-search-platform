"""Spans of one trace from OpenTelemetry Collector logs (debug exporter, detailed, JSON log encoding).
   <collector logs> | python scripts/trace-spans.py <trace id>"""
import json
import re
import sys

tid = sys.argv[1]
spans = []
for line in sys.stdin:
    try:
        msg = json.loads(line).get("msg", "")
    except ValueError:
        continue
    service = scope = None
    span = None
    for l in msg.split("\n"):
        if m := re.search(r"service\.name: Str\((.*)\)", l):
            service = m.group(1)
        elif l.startswith("InstrumentationScope"):
            scope = l.split()[1]
        elif l.startswith("Span #"):
            span = {"service": service, "scope": scope}
            spans.append(span)
        elif span is not None and (m := re.match(r"\s+([A-Za-z ]+?)\s*: (.*)$", l)):
            span[m.group(1)] = m.group(2)
        elif span is not None and (m := re.search(r"-> (url\.(?:path|full)|db\.\w+|rpc\.method): Str\((.*)\)", l)):
            span.setdefault("attrs", []).append(f"{m.group(1)}={m.group(2)[:60]}")
mine = sorted((s for s in spans if s.get("Trace ID") == tid), key=lambda s: s.get("Start time", ""))
for s in mine:
    print(f"  {s.get('Start time', '')[11:23]}  {s['service']:<8} {s.get('Kind', ''):<7} {s.get('Name', ''):<6} "
          f"id {s.get('ID', '')} parent {s.get('Parent ID') or '-':<16} {' '.join(s.get('attrs', []))}  [{s['scope']}]")
print(f"trace {tid}: {len(mine)} spans")
sys.exit(0 if mine else 1)
