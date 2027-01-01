terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

# =============================================================================
# Locals Configuration
# =============================================================================

locals {
  runner_name = "${var.project_name}-github-runner"
  arm64_re    = "^([a-z][0-9]+g[a-z]*|a1)\\."
  all_instance_types = distinct(compact(concat(
    [var.instance_type],
    var.use_spot_instances ? var.spot_instance_types : []
  )))

  user_data = templatefile("${path.module}/user-data.sh", {
    github_url              = var.github_url
    github_token            = var.github_token
    runner_token_secret_arn = var.runner_token_secret_arn
    runner_labels           = var.runner_labels
    runner_count            = var.runner_count_per_instance
    docker_image            = var.docker_image
    runner_docker_image     = var.docker_image

    # Production Features - Distributed Caching
    enable_distributed_cache = var.enable_distributed_cache
    cache_s3_bucket_name     = var.cache_s3_bucket_name
    cache_s3_bucket_region   = var.cache_s3_bucket_region != "" ? var.cache_s3_bucket_region : var.aws_region
    cache_shared             = var.cache_shared

    # Production Features - Centralized Logging
    enable_centralized_logging = var.enable_centralized_logging
    log_group_name             = var.log_group_name
    log_retention_days         = var.log_retention_days

    # Production Features - Runner Monitoring
    enable_runner_monitoring = var.enable_runner_monitoring
    metrics_port             = var.metrics_port
  })
}

# =============================================================================
# GitHub Runner ASG
# =============================================================================

resource "terraform_data" "validate_architecture" {
  lifecycle {
    precondition {
      condition = alltrue([
        for t in local.all_instance_types :
        var.architecture == "arm64" ? can(regex(local.arm64_re, t)) : !can(regex(local.arm64_re, t))
      ])
      error_message = "All configured EC2 instance types (${join(", ", local.all_instance_types)}) must match var.architecture = '${var.architecture}' (Graviton families like t4g/m6g/c7g require architecture = 'arm64')."
    }
  }
}

module "github_runner_asg" {
  source = "../../modules/aws-asg"

  name_prefix         = local.runner_name
  vpc_id              = local.vpc_id
  subnet_ids          = local.subnet_ids
  architecture        = var.architecture
  instance_type       = var.instance_type
  use_spot_instances  = var.use_spot_instances
  spot_max_price      = var.spot_max_price
  spot_instance_types = var.spot_instance_types
  min_size            = var.min_size
  max_size            = var.max_size
  desired_capacity    = var.desired_capacity
  user_data           = local.user_data
  docker_image        = var.docker_image
  root_volume_size    = var.root_volume_size
  root_volume_type    = var.root_volume_type

  # Security configuration
  security_group_ids          = [local.security_group_id]
  enable_imdsv2               = var.enable_imdsv2
  associate_public_ip_address = var.associate_public_ip_address
  egress_cidr_blocks          = var.egress_cidr_blocks
  egress_from_port            = var.egress_from_port
  egress_to_port              = var.egress_to_port
  egress_protocol             = var.egress_protocol

  # IAM permissions for production features
  enable_cloudwatch_logs  = var.enable_centralized_logging
  cache_s3_bucket_name    = var.enable_distributed_cache ? var.cache_s3_bucket_name : ""
  runner_token_secret_arn = var.runner_token_secret_arn

  tags = var.tags
}
