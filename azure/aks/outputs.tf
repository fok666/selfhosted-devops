output "workload_identity_client_id" {
  description = "Client ID of the User-Assigned Managed Identity for AKS Workload Identity"
  value       = var.create_workload_identity ? azurerm_user_assigned_identity.runner[0].client_id : null
}

output "service_account_name" {
  description = "Kubernetes ServiceAccount name bound to Azure Workload Identity"
  value       = local.service_account_name
}

output "service_account_yaml" {
  description = "Ready-to-apply Kubernetes ServiceAccount manifest annotated for AKS Workload Identity (apply before ARC / KEDA pods)"
  value = yamlencode({
    apiVersion = "v1"
    kind       = "ServiceAccount"
    metadata = {
      name      = local.service_account_name
      namespace = var.kubernetes_namespace
      labels = var.create_workload_identity ? {
        "azure.workload.identity/use" = "true"
      } : {}
      annotations = var.create_workload_identity ? {
        "azure.workload.identity/client-id" = azurerm_user_assigned_identity.runner[0].client_id
      } : {}
    }
  })
}

output "rendered_yaml" {
  description = "Rendered Helm values (GitHub ARC / GitLab Runner) or KEDA ScaledJob manifest (Azure DevOps) for GitOps or manual rollout"
  value = (
    var.runner_platform == "github-runner" ? local.arc_values :
    var.runner_platform == "gitlab-runner" ? local.gitlab_values :
    local.azdo_keda_manifest
  )
}
