terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

locals {
  arm64_re     = "^([a-z][0-9]+g[a-z]*|a1)\\."
  is_arm64     = can(regex(local.arm64_re, var.instance_type))
  instance_tag = "${var.project_name}-${var.runner_platform}"

  default_images = {
    "github-runner"      = "ghcr.io/fok666/github-selfhosted-runner:latest-iac"
    "gitlab-runner"      = "ghcr.io/fok666/gitlab-selfhosted-runner:latest-iac"
    "azure-devops-agent" = "ghcr.io/fok666/azure-devops-agent:latest-iac"
  }

  effective_image = var.docker_image != "" ? var.docker_image : local.default_images[var.runner_platform]

  user_data = templatefile("${path.module}/user-data.sh", {
    runner_platform            = var.runner_platform
    docker_image               = local.effective_image
    runner_url                 = var.runner_url
    runner_token               = var.runner_token
    runner_name                = var.runner_name != "" ? var.runner_name : local.instance_tag
    runner_labels              = var.runner_labels
    azp_pool                   = var.azp_pool
    runner_count               = var.runner_count
    ephemeral                  = var.ephemeral
    enable_centralized_logging = var.enable_centralized_logging
    log_group_name             = var.log_group_name != "" ? var.log_group_name : "/aws/runners/${local.instance_tag}"
  })
}

# Validate architecture × instance_type compatibility at plan time
resource "terraform_data" "validate_compatibility" {
  lifecycle {
    precondition {
      condition     = var.architecture == "arm64" ? local.is_arm64 : !local.is_arm64
      error_message = "EC2 instance_type '${var.instance_type}' does not match architecture = '${var.architecture}' (Graviton families like t4g/m6g/c7g require architecture = 'arm64')."
    }
  }
}

data "aws_ami" "ubuntu" {
  count       = var.ami_id == "" ? 1 : 0
  most_recent = true
  owners      = ["099720109477"] # Canonical

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-resolute-26.04-${var.architecture}-server-*"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

data "aws_vpc" "selected" {
  id      = var.vpc_id != "" ? var.vpc_id : null
  default = var.vpc_id == "" ? true : null
}

data "aws_subnets" "selected" {
  count = var.subnet_id == "" ? 1 : 0
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.selected.id]
  }
}

resource "aws_security_group" "runner" {
  name_prefix = "${local.instance_tag}-sg-"
  description = "Security group for single-host ${var.runner_platform} EC2 instance"
  vpc_id      = data.aws_vpc.selected.id

  egress {
    from_port = 0
    to_port   = 0
    protocol  = "-1"
    # trivy:ignore:AVD-AWS-0104 Single-host CI/CD runner requires outbound internet access for control planes and registries.
    cidr_blocks = ["0.0.0.0/0"]
    description = "Allow outbound internet access for CI/CD"
  }

  dynamic "ingress" {
    for_each = var.enable_ssh_access && length(var.ssh_cidr_blocks) > 0 ? [1] : []
    content {
      from_port   = 22
      to_port     = 22
      protocol    = "tcp"
      cidr_blocks = var.ssh_cidr_blocks
      description = "Optional SSH access"
    }
  }

  tags = merge(var.tags, {
    Name      = "${local.instance_tag}-sg"
    ManagedBy = "Terraform"
  })
}

resource "aws_iam_role" "runner" {
  name_prefix = "${local.instance_tag}-role-"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
    }]
  })

  tags = merge(var.tags, {
    Name      = "${local.instance_tag}-role"
    ManagedBy = "Terraform"
  })
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.runner.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_role_policy_attachment" "cloudwatch" {
  count      = var.enable_centralized_logging ? 1 : 0
  role       = aws_iam_role.runner.name
  policy_arn = "arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy"
}

resource "aws_iam_role_policy" "s3_cache" {
  count = var.cache_s3_bucket_name != "" ? 1 : 0
  name  = "${local.instance_tag}-s3-cache"
  role  = aws_iam_role.runner.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:ListBucket"]
      Resource = [
        "arn:aws:s3:::${var.cache_s3_bucket_name}",
        "arn:aws:s3:::${var.cache_s3_bucket_name}/*"
      ]
    }]
  })
}

resource "aws_iam_instance_profile" "runner" {
  name_prefix = "${local.instance_tag}-profile-"
  role        = aws_iam_role.runner.name
}

resource "aws_instance" "runner" {
  ami                         = var.ami_id != "" ? var.ami_id : data.aws_ami.ubuntu[0].id
  instance_type               = var.instance_type
  subnet_id                   = var.subnet_id != "" ? var.subnet_id : try(data.aws_subnets.selected[0].ids[0], null)
  vpc_security_group_ids      = [aws_security_group.runner.id]
  iam_instance_profile        = aws_iam_instance_profile.runner.name
  associate_public_ip_address = var.associate_public_ip_address
  key_name                    = var.key_name != "" ? var.key_name : null
  user_data_base64            = base64encode(local.user_data)
  user_data_replace_on_change = true

  dynamic "instance_market_options" {
    for_each = var.use_spot_instances ? [1] : []
    content {
      market_type = "spot"
      spot_options {
        max_price                      = var.spot_max_price != "" ? var.spot_max_price : null
        spot_instance_type             = "one-time"
        instance_interruption_behavior = "terminate"
      }
    }
  }

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = var.enable_imdsv2 ? "required" : "optional"
    http_put_response_hop_limit = 1
  }

  root_block_device {
    volume_size           = var.root_volume_size
    volume_type           = var.root_volume_type
    encrypted             = true
    delete_on_termination = true
  }

  tags = merge(var.tags, {
    Name           = local.instance_tag
    RunnerPlatform = var.runner_platform
    Architecture   = var.architecture
    ManagedBy      = "Terraform"
  })

  depends_on = [terraform_data.validate_compatibility]
}
