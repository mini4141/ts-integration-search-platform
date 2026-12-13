#!/usr/bin/env bash
# Phase 3: remove what would block terraform destroy (ArgoCD apps, the LoadBalancer, its security group,
# bucket objects), then destroy everything. Safe to re-run.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
source scripts/cloud-lib.sh
aws_check
if [ -f "$(cygpath -u "$KUBECONFIG" 2>/dev/null || echo "$KUBECONFIG")" ] && kubectl get nodes --request-timeout=15s >/dev/null 2>&1; then
  log "ArgoCD applications (root first, so it cannot recreate the others)"
  kubectl -n argocd delete application root --wait=true --ignore-not-found
  kubectl -n argocd delete applications --all --wait=true --ignore-not-found
  log "namespaces with the LoadBalancer service and the workloads"
  kubectl delete namespace tsis monitoring --wait=true --ignore-not-found --timeout=5m || true
  helm -n argocd uninstall argocd --wait --timeout 5m || true
fi
log "wait for load balancers in the VPC to go"
VPC="$(aws ec2 describe-vpcs --filters "Name=tag:Project,Values=$PROJECT" --query 'Vpcs[0].VpcId' --output text 2>/dev/null || echo None)"
if [ "$VPC" != None ]; then
  for _ in $(seq 1 30); do
    n="$(aws elb describe-load-balancers --query "length(LoadBalancerDescriptions[?VPCId=='$VPC'])" --output text)"
    [ "$n" = 0 ] && break; sleep 10
  done
  # Security groups the in-tree load balancer controller created (k8s-elb-*) would block the VPC delete.
  for sg in $(aws ec2 describe-security-groups --filters "Name=vpc-id,Values=$VPC" "Name=group-name,Values=k8s-elb-*" --query 'SecurityGroups[].GroupId' --output text); do
    aws ec2 delete-security-group --group-id "$sg" || true
  done
fi
log "terraform destroy (ECR and S3 are force-deletable, the secret has no recovery window)"
terraform -chdir=infra init -input=false >/dev/null
terraform -chdir=infra destroy -input=false -auto-approve
[ -n "${ECR_REGISTRY:-}" ] && docker logout "$ECR_REGISTRY" >/dev/null 2>&1 || true
docker images --format '{{.Repository}}:{{.Tag}}' | grep -E "\.dkr\.ecr\..*/$PROJECT/" | xargs -r docker image rm >/dev/null 2>&1 || true
rm -f .local/kubeconfig-eks .local/values-eks.yaml .local/root-app.yaml
date -u +%FT%TZ > .local/cloud-end
log "destroy finished"
