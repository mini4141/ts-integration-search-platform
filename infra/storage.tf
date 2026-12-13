resource "aws_ecr_repository" "images" {
  for_each             = toset(var.images)
  name                 = "${var.project}/${each.value}"
  image_tag_mutability = "MUTABLE"
  force_delete         = true
  image_scanning_configuration {
    scan_on_push = true
  }
}

resource "random_id" "bucket" {
  byte_length = 3
}

# Partner feed files.
resource "aws_s3_bucket" "feeds" {
  bucket        = "${var.project}-feeds-${random_id.bucket.hex}"
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "feeds" {
  bucket                  = aws_s3_bucket.feeds.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "feeds" {
  bucket = aws_s3_bucket.feeds.id
  rule {
    id     = "expire-feeds"
    status = "Enabled"
    filter {}
    expiration {
      days = 1
    }
  }
}
