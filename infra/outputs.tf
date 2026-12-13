output "cluster_name" { value = aws_eks_cluster.main.name }
output "region" { value = var.region }
output "ecr_registry" { value = split("/", aws_ecr_repository.images["node"].repository_url)[0] }
output "ecr_prefix" { value = "${split("/", aws_ecr_repository.images["node"].repository_url)[0]}/${var.project}" }
output "feed_bucket" { value = aws_s3_bucket.feeds.bucket }
output "app_role_arn" { value = aws_iam_role.app.arn }
output "docdb_endpoint" { value = aws_docdb_cluster.main.endpoint }
output "mongodb_secret_id" { value = aws_secretsmanager_secret.mongodb_uri.name }
