"""F2 integration: raw records in feed.raw come out of the worker in feed.enriched with a category and a score."""
import json
import os
import threading
import time

from confluent_kafka import Consumer, Producer
from confluent_kafka.admin import AdminClient, NewTopic
from testcontainers.core.container import DockerContainer
from testcontainers.core.waiting_utils import wait_for_logs

from worker.main import ENRICHED, RAW, run

HOST = os.environ.get("TESTCONTAINERS_HOST_OVERRIDE", "localhost")
PORT = 39094


def kafka_container():
    c = DockerContainer("apache/kafka:3.9.0").with_bind_ports(9092, PORT)
    c.with_kwargs(labels={"project": "ts-integration-search-platform"})
    env = {
        "KAFKA_NODE_ID": "1", "KAFKA_PROCESS_ROLES": "broker,controller",
        "KAFKA_LISTENERS": "PLAINTEXT://:9092,CONTROLLER://:9093",
        "KAFKA_ADVERTISED_LISTENERS": f"PLAINTEXT://{HOST}:{PORT}",
        "KAFKA_CONTROLLER_LISTENER_NAMES": "CONTROLLER",
        "KAFKA_LISTENER_SECURITY_PROTOCOL_MAP": "PLAINTEXT:PLAINTEXT,CONTROLLER:PLAINTEXT",
        "KAFKA_CONTROLLER_QUORUM_VOTERS": "1@localhost:9093", "KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR": "1",
        "KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR": "1", "KAFKA_TRANSACTION_STATE_LOG_MIN_ISR": "1",
        "KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS": "0", "KAFKA_HEAP_OPTS": "-Xmx384m -Xms384m",
    }
    for k, v in env.items():
        c.with_env(k, v)
    return c


def test_worker_enriches_raw_records():
    with kafka_container() as kafka:
        wait_for_logs(kafka, "Kafka Server started", timeout=120)
        brokers = f"{HOST}:{PORT}"
        admin = AdminClient({"bootstrap.servers": brokers})
        for f in admin.create_topics([NewTopic(t, 3, 1) for t in (RAW, ENRICHED)]).values():
            f.result()
        producer = Producer({"bootstrap.servers": brokers})
        for i in range(50):
            producer.produce(RAW, key=f"t:{i}", value=json.dumps({"id": f"t:{i}", "partner": "t", "run_id": "r", "sku": str(i),
                                                                   "title": f"Vela Wireless Earbuds {i}", "price_cents": 2999,
                                                                   "rating": 4.6, "reviews": 800}))
        producer.flush()

        stop = threading.Event()
        worker = threading.Thread(target=run, args=(brokers, stop, "enricher-test"), daemon=True)
        worker.start()
        consumer = Consumer({"bootstrap.servers": brokers, "group.id": "f2-test", "auto.offset.reset": "earliest"})
        consumer.subscribe([ENRICHED])
        docs, deadline = [], time.time() + 90
        while len(docs) < 50 and time.time() < deadline:
            m = consumer.poll(1.0)
            if m is not None and not m.error():
                docs.append(json.loads(m.value()))
        consumer.close()
        stop.set()
        worker.join(10)

        assert len(docs) == 50
        assert {d["category"] for d in docs} == {"audio"}
        assert all(d["price"] == 29.99 and d["popularity"] > 0 for d in docs)
