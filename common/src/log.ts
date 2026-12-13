import pino from 'pino';

// Structured JSON logs to stdout.
export const log = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: { service: process.env.OTEL_SERVICE_NAME ?? 'tsis' },
  timestamp: pino.stdTimeFunctions.isoTime,
});
