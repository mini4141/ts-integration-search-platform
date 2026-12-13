"""Enrichment worker: feed.raw -> enrich -> feed.enriched (consumer group `enricher`)."""
import json
import logging
import os
import signal
import sys
import threading
from wsgiref.simple_server import WSGIRequestHandler, make_server

from confluent_kafka import Consumer, KafkaError, KafkaException, Producer
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from prometheus_client import Counter, Histogram, make_wsgi_app

from worker.enrich import enrich

RAW, ENRICHED = "feed.raw", "feed.enriched"
ENRICHED_TOTAL = Counter("worker_enriched_records_total", "Records enriched and published", ["category"])
FAILED_TOTAL = Counter("worker_failed_records_total", "Records that could not be enriched")
BATCH_SECONDS = Histogram("worker_batch_duration_seconds", "Enrich and publish one batch", buckets=(0.01, 0.05, 0.1, 0.25, 0.5, 1, 2))


class JsonFormatter(logging.Formatter):
    def format(self, record):
        return json.dumps({"time": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"), "level": record.levelname.lower(),
                           "service": "worker", "msg": record.getMessage()})


log = logging.getLogger("worker")


def setup_tracing():
    if os.environ.get("OTEL_SDK_DISABLED") == "true":
        return
    provider = TracerProvider(resource=Resource.create({"service.name": os.environ.get("OTEL_SERVICE_NAME", "worker")}))
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(provider)


def serve_http(port: int):
    metrics = make_wsgi_app()

    def app(environ, start_response):
        if environ["PATH_INFO"] == "/healthz":
            start_response("200 OK", [("Content-Type", "application/json")])
            return [b'{"status":"ok"}']
        return metrics(environ, start_response)

    class Quiet(WSGIRequestHandler):
        def log_message(self, *args):
            pass

    server = make_server("0.0.0.0", port, app, handler_class=Quiet)
    threading.Thread(target=server.serve_forever, daemon=True).start()


def process_batch(messages, producer) -> int:
    n = 0
    for m in messages:
        if m.error():
            log.warning("kafka error %s", m.error())
            continue
        try:
            doc = enrich(json.loads(m.value()))
        except (KeyError, ValueError) as err:
            FAILED_TOTAL.inc()
            log.warning("skipped record: %s", err)
            continue
        producer.produce(ENRICHED, key=doc["id"], value=json.dumps(doc))
        producer.poll(0)
        ENRICHED_TOTAL.labels(doc["category"]).inc()
        n += 1
    producer.flush()
    return n


def run(brokers: str, stop: threading.Event, group: str = "enricher"):
    consumer = Consumer({"bootstrap.servers": brokers, "group.id": group, "auto.offset.reset": "earliest",
                         "enable.auto.commit": False})
    # gzip: kafkajs (the indexer) decodes gzip natively, not lz4.
    producer = Producer({"bootstrap.servers": brokers, "linger.ms": 20, "compression.type": "gzip"})
    consumer.subscribe([RAW])
    tracer = trace.get_tracer("worker")
    log.info("enriching %s -> %s", RAW, ENRICHED)
    try:
        while not stop.is_set():
            messages = consumer.consume(num_messages=500, timeout=1.0)
            if not messages:
                continue
            with tracer.start_as_current_span("enrich batch") as span, BATCH_SECONDS.time():
                n = process_batch(messages, producer)
                span.set_attribute("messaging.batch.message_count", len(messages))
                span.set_attribute("worker.enriched", n)
            try:
                consumer.commit(asynchronous=False)
            except KafkaException as err:
                # Nothing to commit when the batch held only errors (for example a topic not created yet).
                if err.args[0].code() != KafkaError._NO_OFFSET:
                    raise
    finally:
        consumer.close()


def main():
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    logging.basicConfig(level=logging.INFO, handlers=[handler])
    setup_tracing()
    serve_http(int(os.environ.get("PORT", "9100")))
    stop = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    run(os.environ.get("KAFKA_BROKERS", "localhost:9092"), stop)


if __name__ == "__main__":
    main()
