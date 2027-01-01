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

  default_tags {
    tags = merge(
      {
        Environment = "production"
        ManagedBy   = "terraform"
        Purpose     = "azure-devops-agent"
      },
      var.tags
    )
  }
}

# =============================================================================
# User Data Configuration
# =============================================================================

locals {
  arm64_re = "^([a-z][0-9]+g[a-z]*|a1)\\."
  user_data_rendered = templatefile("${path.module}/user-data.sh", {
    azp_url                       = var.azp_url
    azp_token                     = var.azp_token
    runner_token_secret_arn       = var.runner_token_secret_arn
    azp_pool                      = var.azp_pool
    azp_agent_name                = var.azp_agent_name_prefix
    agent_count                   = var.agent_count_per_instance
    docker_image                  = var.docker_image
    enable_distributed_cache      = var.enable_distributed_cache
    cache_s3_bucket_name          = var.cache_s3_bucket_name
    cache_s3_region               = var.cache_s3_region != "" ? var.cache_s3_region : var.aws_region
    cache_s3_prefix               = var.cache_s3_prefix
    cache_shared                  = var.cache_shared
    enable_centralized_logging    = var.enable_centralized_logging
    cloudwatch_log_group_name     = var.cloudwatch_log_group_name
    cloudwatch_log_retention_days = var.cloudwatch_log_retention_days
    cloudwatch_log_region         = var.aws_region
    enable_agent_monitoring       = var.enable_agent_monitoring
    metrics_port                  = var.metrics_port
  })
}

# =============================================================================
# Azure DevOps Agent ASG
# =============================================================================

resource "terraform_data" "validate_architecture" {
  lifecycle {
    precondition {
      condition = alltrue([
        for t in var.instance_types :
        var.architecture == "arm64" ? can(regex(local.arm64_re, t)) : !can(regex(local.arm64_re, t))
      ])
      error_message = "All configured EC2 instance_types (${join(", ", var.instance_types)}) must match var.architecture = '${var.architecture}' (Graviton families like t4g/m6g/c7g require architecture = 'arm64')."
    }
  }
}

module "agent_asg" {
  source = "../../modules/aws-asg"

  name_prefix  = "${var.project_name}-azdevops-agent"
  vpc_id       = local.vpc_id
  subnet_ids   = local.subnet_ids
  architecture = var.architecture

  user_data    = local.user_data_rendered
  docker_image = var.docker_image

  enable_cloudwatch_logs  = var.enable_centralized_logging
  cache_s3_bucket_name    = var.enable_distributed_cache ? var.cache_s3_bucket_name : ""
  runner_token_secret_arn = var.runner_token_secret_arn

  instance_type       = var.instance_types[0]
  spot_instance_types = var.instance_types
  use_spot_instances  = var.use_spot_instances
  spot_max_price      = var.spot_max_price

  min_size         = var.min_instances
  max_size         = var.max_instances
  desired_capacity = var.default_instances

  enable_monitoring = true

  # Security configuration
  security_group_ids          = [local.security_group_id]
  enable_imdsv2               = var.enable_imdsv2
  associate_public_ip_address = var.associate_public_ip_address
  egress_cidr_blocks          = var.egress_cidr_blocks
  egress_from_port            = var.egress_from_port
  egress_to_port              = var.egress_to_port
  egress_protocol             = var.egress_protocol

  tags = merge(
    var.tags,
    {
      Agent = "azure-devops"
      Pool  = var.azp_pool
    }
  )
}
