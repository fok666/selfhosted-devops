output "irsa_role_arn" {
  description = "IRSA IAM role ARN to annotate on the runner ServiceAccount"
  value       = var.create_irsa_role ? aws_iam_role.irsa[0].arn : null
}

output "service_account_name" {
  description = "Kubernetes ServiceAccount name bound to IRSA"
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
