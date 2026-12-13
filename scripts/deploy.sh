#!/usr/bin/env bash
# Phase 2: Terraform (VPC, EKS, ECR, DocumentDB, S3, Secrets Manager, IRSA), images to ECR, ArgoCD and the
# app of apps (platform with DocumentDB and S3, Prometheus, Alertmanager, Grafana), feed files to S3.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
source scripts/cloud-lib.sh
aws_check
TAG="$(git rev-parse --short=7 HEAD)"
mkdir -p .local
[ -f .local/cloud-start ] || date -u +%FT%TZ > .local/cloud-start
log "cloud window started $(cat .local/cloud-start)"

log "terraform apply"
terraform -chdir=infra init -input=false >/dev/null
terraform -chdir=infra apply -input=false -auto-approve
out() { terraform -chdir=infra output -raw "$1"; }
{
  echo "CLUSTER_NAME=$(out cluster_name)"
  echo "ECR_REGISTRY=$(out ecr_registry)"
  echo "ECR_PREFIX=$(out ecr_prefix)"
  echo "FEED_BUCKET=$(out feed_bucket)"
  echo "APP_ROLE_ARN=$(out app_role_arn)"
  echo "MONGODB_SECRET_ID=$(out mongodb_secret_id)"
  echo "IMAGE_TAG=$TAG"
} > .local/cloud.env
set -a; source .local/cloud.env; set +a

log "kubeconfig"
aws eks update-kubeconfig --name "$CLUSTER_NAME" --region "$AWS_REGION" --kubeconfig "$KUBECONFIG" >/dev/null
kubectl wait node --all --for=condition=Ready --timeout=600s

log "images to ECR ($TAG)"
aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$ECR_REGISTRY" >/dev/null
docker compose build -q connectors worker
for img in node worker; do
  docker tag "tsis-$img:local" "$ECR_PREFIX/$img:$TAG"
  docker push -q "$ECR_PREFIX/$img:$TAG"
done

log "ArgoCD and the app of apps (values stay in the cluster: nothing account-specific is committed)"
umask 077
cat > .local/values-eks.yaml <<VALUES
image: {registry: "$ECR_PREFIX", tag: "$TAG", pullPolicy: IfNotPresent}
awsRegion: "$AWS_REGION"
feedBucket: "$FEED_BUCKET"
serviceAccount: {roleArn: "$APP_ROLE_ARN"}
mongodb: {internal: false, secretId: "$MONGODB_SECRET_ID"}
s3: {internal: false}
search: {serviceType: LoadBalancer}
VALUES
bash scripts/argocd-root.sh .local/values-eks.yaml

log "public endpoint"
for _ in $(seq 1 60); do
  host="$(kubectl -n tsis get svc search -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')"
  [ -n "$host" ] && break; sleep 5
done
echo "CLOUD_URL=http://$host" >> .local/cloud.env
wait_for "load balancer DNS and health" 150 curl -sf "http://$host/healthz"
curl -s "http://$host/healthz"; echo

log "feed files to S3 and connector configs to DocumentDB"
kubectl -n tsis port-forward svc/connectors 18131:8081 >/dev/null 2>&1 & PF=$!
trap 'kill $PF 2>/dev/null || true' EXIT
wait_for "connectors port-forward" 30 curl -sf http://localhost:18131/healthz
UPLOAD=aws bash scripts/seed.sh http://localhost:18131
log "deployed: http://$host  (capture with scripts/capture-proof.sh phase2-cloud)"
