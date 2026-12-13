#!/usr/bin/env bash
# Phase 2: list the deployed cloud resources (Terraform state and describe calls) into proof/phase2-cloud/resources.txt.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
source scripts/cloud-lib.sh
P=proof/phase2-cloud
mkdir -p "$P"
{
  echo "# $(date -u +%FT%TZ) resources created by Terraform (infra/), region $AWS_REGION"
  terraform -chdir=infra state list
  echo; echo "# EKS cluster and node group"
  aws eks describe-cluster --name "$CLUSTER_NAME" --query 'cluster.{name:name,version:version,status:status}' --output table
  aws eks describe-nodegroup --cluster-name "$CLUSTER_NAME" --nodegroup-name default --query 'nodegroup.{status:status,instanceTypes:instanceTypes,size:scalingConfig.desiredSize}' --output table
  echo; echo "# Amazon DocumentDB (MongoDB compatible): one instance, TLS, private to the VPC"
  aws docdb describe-db-clusters --db-cluster-identifier "$PROJECT" --query 'DBClusters[0].{engine:Engine,version:EngineVersion,status:Status,deletionProtection:DeletionProtection,backupDays:BackupRetentionPeriod,encrypted:StorageEncrypted}' --output table
  aws docdb describe-db-instances --query "DBInstances[?starts_with(DBInstanceIdentifier,'$PROJECT')].[DBInstanceIdentifier,DBInstanceClass,DBInstanceStatus,PubliclyAccessible]" --output text
  aws ec2 describe-security-groups --filters "Name=group-name,Values=$PROJECT-docdb" --query 'SecurityGroups[0].IpPermissions[].[FromPort,IpRanges[0].CidrIp]' --output text | sed 's/^/docdb ingress: /'
  echo; echo "# Secrets Manager: the DocumentDB URI (value not shown)"
  aws secretsmanager describe-secret --secret-id "$MONGODB_SECRET_ID" --query '{name:Name,description:Description}' --output table
  echo; echo "# ECR images (scan on push)"
  for r in node worker; do aws ecr describe-images --repository-name "$PROJECT/$r" --query 'imageDetails[].[repositoryName,imageTags[0],imageSizeInBytes,imageScanStatus.status]' --output text; done
  echo; echo "# S3 feed bucket and the IRSA role"
  aws s3 ls "s3://$FEED_BUCKET/"
  aws iam get-role --role-name "$PROJECT-app" --query 'Role.AssumeRolePolicyDocument.Statement[0].Condition' --output json
  aws iam get-role-policy --role-name "$PROJECT-app" --policy-name feeds-and-secret --query 'PolicyDocument.Statement[].Action' --output text
  echo; echo "# public load balancer (classic, created by the search Service: REST on 80, gRPC on 50051)"
  aws elb describe-load-balancers --query "LoadBalancerDescriptions[?DNSName=='${CLOUD_URL#http://}'].[LoadBalancerName,Scheme,ListenerDescriptions[].Listener.LoadBalancerPort|join(',',@[].to_string(@))]" --output text
  echo; echo "# no NAT gateway"
  aws ec2 describe-nat-gateways --filter "Name=tag:Project,Values=$PROJECT" --query 'length(NatGateways)' --output text | sed 's/^/NAT gateways: /'
  echo; echo "# Kubernetes"
  kubectl get nodes -o wide
  kubectl -n argocd get applications
  kubectl get pods -A -o wide | grep -vE '^kube-system'
  kubectl -n tsis get svc search
  echo; echo "# images come from ECR; the services carry no AWS keys (IRSA web identity)"
  kubectl -n tsis get pods -o jsonpath='{range .items[*]}{.spec.containers[0].image}{"\n"}{end}' | sort -u
  kubectl -n tsis get pod -l app=connectors -o jsonpath='{range .items[0].spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -E '^(AWS_ROLE_ARN|AWS_WEB_IDENTITY_TOKEN_FILE|MONGODB_SECRET_ID)$'
} 2>&1 | redact > "$P/resources.txt"
log "resources written to $P/resources.txt"
