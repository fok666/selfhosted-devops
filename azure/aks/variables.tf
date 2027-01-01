variable "project_name" {
  description = "Project name prefix"
  type        = string
  default     = "aks-runners"
}

variable "location" {
  description = "Azure region"
  type        = string
  default     = "East US"
}

variable "aks_cluster_name" {
  description = "Existing Azure Kubernetes Service (AKS) cluster name"
  type        = string
}

variable "aks_resource_group_name" {
  description = "Resource group containing the AKS cluster and Managed Identity"
  type        = string
  default     = ""
}

variable "create_workload_identity" {
  description = "Create a User-Assigned Managed Identity and Federated Identity Credential for AKS Workload Identity"
  type        = bool
  default     = true
}

variable "aks_oidc_issuer_url" {
  description = "AKS cluster OIDC issuer URL (required when create_workload_identity = true)"
  type        = string
  default     = ""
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

variable "kubernetes_namespace" {
  description = "Target Kubernetes namespace for runner pods"
  type        = string
  default     = "ci-runners"
}

variable "kubernetes_secret_name" {
  description = "Name of pre-created Kubernetes Secret holding runner credentials (never commit secrets in Terraform)"
  type        = string
  default     = "ci-runner-secret"
}

variable "azp_pool" {
  description = "Azure DevOps agent pool name (only used when runner_platform = azure-devops-agent)"
  type        = string
  default     = "Default"
}

variable "docker_image" {
  description = "Runner container image (defaults to ghcr.io/fok666/<platform>:latest-k8s)"
  type        = string
  default     = ""
}

variable "architecture" {
  description = "Target AKS node pool architecture nodeSelector (amd64 or arm64)"
  type        = string
  default     = "amd64"

  validation {
    condition     = contains(["amd64", "arm64"], var.architecture)
    error_message = "architecture must be either 'amd64' or 'arm64'."
  }
}

variable "container_mode" {
  description = "Container build mode inside AKS: kubernetes (rootless/native), none (IaC/deploy only), or dind (requires allow_privileged_dind = true)"
  type        = string
  default     = "kubernetes"

  validation {
    condition     = contains(["kubernetes", "dind", "none"], var.container_mode)
    error_message = "container_mode must be one of: kubernetes, dind, none."
  }
}

variable "allow_privileged_dind" {
  description = "Explicit opt-in acknowledgement when container_mode = 'dind' (isolate onto tainted CI nodes)"
  type        = bool
  default     = false
}

variable "storage_class_name" {
  description = "AKS StorageClass used for ARC kubernetes container mode work volumes"
  type        = string
  default     = "managed-csi"
}

variable "min_runners" {
  description = "Minimum runner replicas (0 enables scale-to-zero)"
  type        = number
  default     = 0
}

variable "max_runners" {
  description = "Maximum parallel runner pods"
  type        = number
  default     = 10
}

variable "cache_storage_account_id" {
  description = "Optional Azure Storage Account resource ID for distributed build caching via Workload Identity RBAC"
  type        = string
  default     = ""
}

variable "enable_runner_monitoring" {
  description = "Expose Prometheus metrics endpoint (GitLab Runner Helm chart)"
  type        = bool
  default     = true
}

variable "enable_helm_deploy" {
  description = "Deploy Helm releases directly via Terraform (set false to export rendered YAML for ArgoCD/Flux GitOps)"
  type        = bool
  default     = true
}

variable "tags" {
  description = "Additional Azure tags"
  type        = map(string)
  default     = {}
}
