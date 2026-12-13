variable "project" {
  type    = string
  default = "ts-integration-search-platform"
}
variable "owner" {
  type    = string
  default = "alvieirvansyah"
}
variable "region" {
  type    = string
  default = "ap-southeast-2"
}
variable "aws_profile" {
  type    = string
  default = "deployer"
}
variable "cluster_version" {
  type    = string
  default = "1.35"
}
variable "node_instance_type" {
  description = "One node; Elasticsearch needs the memory"
  type        = string
  default     = "t3.large"
}
variable "docdb_instance_class" {
  type    = string
  default = "db.t3.medium"
}
variable "images" {
  description = "ECR repositories, one per image"
  type        = list(string)
  default     = ["node", "worker"]
}
