{{- define "tsis.image" -}}
{{- $root := index . 0 -}}{{- $name := index . 1 -}}
{{- if $root.Values.image.registry -}}
{{ $root.Values.image.registry }}/{{ $name }}:{{ $root.Values.image.tag }}
{{- else -}}
tsis-{{ $name }}:{{ $root.Values.image.tag }}
{{- end -}}
{{- end -}}

{{- define "tsis.labels" -}}
app.kubernetes.io/part-of: tsis
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}

{{/* Environment shared by the TypeScript services. */}}
{{- define "tsis.nodeEnv" -}}
- {name: KAFKA_BROKERS, value: "kafka:9092"}
- {name: ELASTICSEARCH_URL, value: "http://elasticsearch:9200"}
- {name: FEED_BUCKET, value: {{ .Values.feedBucket | quote }}}
- {name: AWS_REGION, value: {{ .Values.awsRegion | quote }}}
- {name: OTEL_EXPORTER_OTLP_ENDPOINT, value: "http://otel-collector:4317"}
- {name: KAFKAJS_NO_PARTITIONER_WARNING, value: "1"}
{{- if .Values.mongodb.internal }}
- {name: MONGODB_URI, value: "mongodb://mongodb:27017/tsis"}
{{- else }}
- {name: MONGODB_SECRET_ID, value: {{ required "mongodb.secretId is required when mongodb.internal=false" .Values.mongodb.secretId | quote }}}
{{- end }}
{{- if .Values.s3.internal }}
- {name: S3_ENDPOINT, value: "http://s3mock:9090"}
{{- end }}
{{- end -}}
