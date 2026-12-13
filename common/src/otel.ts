// OpenTelemetry bootstrap. Loaded first with `node --import ./dist/common/src/otel.js`.
// Exports traces over OTLP gRPC to OTEL_EXPORTER_OTLP_ENDPOINT; OTEL_SDK_DISABLED=true turns it off.
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-grpc';

if (process.env.OTEL_SDK_DISABLED !== 'true') {
  const sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter(),
    instrumentations: [
      getNodeAutoInstrumentations({
        // Kafka spans would be one per message (20,000 per run); the pipeline is followed by metrics instead.
        '@opentelemetry/instrumentation-kafkajs': { enabled: false },
        '@opentelemetry/instrumentation-fs': { enabled: false },
        '@opentelemetry/instrumentation-dns': { enabled: false },
        '@opentelemetry/instrumentation-net': { enabled: false },
        '@opentelemetry/instrumentation-pino': { enabled: true },
        // Health checks and Prometheus scrapes are not traced.
        '@opentelemetry/instrumentation-http': { ignoreIncomingRequestHook: (req) => /^\/(healthz|livez|metrics)/.test(req.url ?? '') },
      }),
    ],
  });
  sdk.start();
  process.on('SIGTERM', () => { sdk.shutdown().finally(() => process.exit(0)); });
}
