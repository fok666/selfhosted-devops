output "workload_identity_client_id" {
  description = "Client ID of the User-Assigned Managed Identity for AKS Workload Identity"
  value       = var.create_workload_identity ? azurerm_user_assigned_identity.runner[0].client_id : null
}

output "service_account_name" {
  description = "Kubernetes ServiceAccount name bound to Azure Workload Identity"
  value       = local.service_account_name
}

output "rendered_yaml" {
  description = "Rendered Helm values (GitHub ARC / GitLab Runner) or KEDA ScaledJob manifest (Azure DevOps) for GitOps or manual rollout"
  value = (
    var.runner_platform == "github-runner" ? local.arc_values :
    var.runner_platform == "gitlab-runner" ? local.gitlab_values :
    local.azdo_keda_manifest
  )
}
