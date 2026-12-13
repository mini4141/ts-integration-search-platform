# Amazon DocumentDB (MongoDB compatible): one db.t3.medium instance, private to the VPC, TLS on.
# The connection URI is stored in Secrets Manager; the services read it at start-up through IRSA.
resource "aws_security_group" "docdb" {
  name        = "${var.project}-docdb"
  description = "DocumentDB, reachable from inside the VPC only"
  vpc_id      = aws_vpc.main.id
  ingress {
    description = "DocumentDB from the VPC"
    from_port   = 27017
    to_port     = 27017
    protocol    = "tcp"
    cidr_blocks = [aws_vpc.main.cidr_block]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "random_password" "docdb" {
  length  = 24
  special = false
}

resource "aws_docdb_subnet_group" "main" {
  name       = var.project
  subnet_ids = aws_subnet.public[*].id
}

resource "aws_docdb_cluster" "main" {
  cluster_identifier              = var.project
  engine                          = "docdb"
  engine_version                  = "5.0.0"
  master_username                 = "tsis"
  master_password                 = random_password.docdb.result
  db_subnet_group_name            = aws_docdb_subnet_group.main.name
  vpc_security_group_ids          = [aws_security_group.docdb.id]
  backup_retention_period         = 1
  skip_final_snapshot             = true
  deletion_protection             = false
  apply_immediately               = true
  enabled_cloudwatch_logs_exports = []
}

resource "aws_docdb_cluster_instance" "main" {
  identifier         = "${var.project}-1"
  cluster_identifier = aws_docdb_cluster.main.id
  instance_class     = var.docdb_instance_class
  apply_immediately  = true
}

resource "aws_secretsmanager_secret" "mongodb_uri" {
  name                    = "${var.project}/mongodb-uri"
  description             = "DocumentDB connection URI for the connectors and indexer"
  recovery_window_in_days = 0
}

resource "aws_secretsmanager_secret_version" "mongodb_uri" {
  secret_id     = aws_secretsmanager_secret.mongodb_uri.id
  secret_string = "mongodb://tsis:${random_password.docdb.result}@${aws_docdb_cluster.main.endpoint}:27017/tsis?tls=true&tlsCAFile=/app/certs/global-bundle.pem&replicaSet=rs0&readPreference=secondaryPreferred&retryWrites=false&authMechanism=SCRAM-SHA-1"
}
