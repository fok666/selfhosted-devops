variable "project_name" {
  description = "Project name prefix for AWS resources"
  type        = string
  default     = "dev-runner"
}

variable "aws_region" {
  description = "AWS region"
  type        = string
  default     = "us-east-1"
}

variable "runner_platform" {
  description = "CI/CD runner platform: github-runner, gitlab-runner, or azure-devops-agent"
  type        = string
  default     = "github-runner"

  validation {
    condition     = contains(["github-runner", "gitlab-runner", "azure-devops-agent"], var.runner_platform)
    error_message = "runner_platform must be one of: github-runner, gitlab-runner, azure-devops-agent."
  }
}

variable "runner_url" {
  description = "CI/CD platform URL (GitHub repo/org URL, GitLab URL, or Azure DevOps org URL)"
  type        = string
}

variable "runner_token" {
  description = "Runner registration/auth token or PAT (inject via TF_VAR_runner_token; never commit)"
  type        = string
  sensitive   = true
}

variable "runner_name" {
  description = "Runner/agent display name (defaults to <project_name>-<runner_platform>)"
  type        = string
  default     = ""
}

variable "runner_labels" {
  description = "Comma-separated runner labels (GitHub) or tags (GitLab)"
  type        = string
  default     = "self-hosted,linux,aws,ec2-single"
}

variable "azp_pool" {
  description = "Azure DevOps agent pool name (only used when runner_platform = azure-devops-agent)"
  type        = string
  default     = "Default"
}

variable "runner_count" {
  description = "Number of runner containers on this EC2 host (0 = auto-detect from vCPU count)"
  type        = number
  default     = 1

  validation {
    condition     = var.runner_count >= 0 && var.runner_count <= 32
    error_message = "runner_count must be between 0 and 32."
  }
}

variable "ephemeral" {
  description = "Run container in single-job ephemeral mode (with restart policy to relaunch clean containers)"
  type        = bool
  default     = true
}

variable "docker_image" {
  description = "Runner Docker image (defaults to ghcr.io/fok666/<platform>:latest-iac)"
  type        = string
  default     = ""
}

variable "architecture" {
  description = "CPU architecture for EC2 instance and Ubuntu AMI lookup (amd64 or arm64)"
  type        = string
  default     = "amd64"

  validation {
    condition     = contains(["amd64", "arm64"], var.architecture)
    error_message = "architecture must be either 'amd64' or 'arm64'."
  }
}

variable "instance_type" {
  description = "EC2 instance type (must match architecture, e.g. t3.medium for amd64 or t4g.medium for arm64)"
  type        = string
  default     = "t3.medium"
}

variable "ami_id" {
  description = "Optional custom AMI ID (leave empty for latest Ubuntu 26.04 LTS matching var.architecture)"
  type        = string
  default     = ""
}

variable "use_spot_instances" {
  description = "Launch as an EC2 Spot instance for 60-90% savings"
  type        = bool
  default     = false
}

variable "spot_max_price" {
  description = "Optional Spot max price (empty = on-demand cap)"
  type        = string
  default     = ""
}

variable "root_volume_size" {
  description = "Root EBS volume size in GB"
  type        = number
  default     = 64
}

variable "root_volume_type" {
  description = "Root EBS volume type"
  type        = string
  default     = "gp3"
}

variable "vpc_id" {
  description = "Existing VPC ID (empty = default VPC)"
  type        = string
  default     = ""
}

variable "subnet_id" {
  description = "Existing subnet ID (empty = first subnet in VPC)"
  type        = string
  default     = ""
}

variable "associate_public_ip_address" {
  description = "Assign a public IP to the instance (set false when launching in a private subnet with NAT Gateway)"
  type        = bool
  default     = false
}

variable "enable_imdsv2" {
  description = "Require IMDSv2 session tokens (recommended)"
  type        = bool
  default     = true
}

variable "enable_ssh_access" {
  description = "Allow SSH inbound access (disabled by default; prefer AWS SSM Session Manager)"
  type        = bool
  default     = false
}

variable "ssh_cidr_blocks" {
  description = "CIDR blocks allowed for SSH when enable_ssh_access = true"
  type        = list(string)
  default     = []

  validation {
    condition     = !var.enable_ssh_access || length(var.ssh_cidr_blocks) > 0
    error_message = "ssh_cidr_blocks must be non-empty when enable_ssh_access = true."
  }
}

variable "key_name" {
  description = "Optional EC2 key pair name"
  type        = string
  default     = ""
}

variable "enable_centralized_logging" {
  description = "Attach CloudWatchAgentServerPolicy for centralized logging"
  type        = bool
  default     = true
}

variable "log_group_name" {
  description = "Optional CloudWatch log group name"
  type        = string
  default     = ""
}

variable "cache_s3_bucket_name" {
  description = "Optional S3 bucket name for distributed build caching"
  type        = string
  default     = ""
}

variable "tags" {
  description = "Additional AWS resource tags"
  type        = map(string)
  default     = {}
}
