mock_provider "aws" {}
mock_provider "helm" {}

run "validate_eks_github_arc_arm64_scale_to_zero" {
  command = plan

  variables {
    project_name          = "ekstest"
    eks_cluster_name      = "test-eks"
    eks_oidc_provider_arn = "arn:aws:iam::123456789012:oidc-provider/oidc.eks.us-east-1.amazonaws.com/id/TEST"
    eks_oidc_provider_url = "https://oidc.eks.us-east-1.amazonaws.com/id/TEST"
    runner_platform       = "github-runner"
    runner_url            = "https://github.com/example-org/example-repo"
    architecture          = "arm64"
    container_mode        = "kubernetes"
    min_runners           = 0
    max_runners           = 10
    cache_s3_bucket_name  = "test-cache-bucket"
  }

  assert {
    condition     = length(aws_iam_role.irsa) == 1
    error_message = "IRSA role should be planned when create_irsa_role = true"
  }

  assert {
    condition     = length(helm_release.github_arc) == 1
    error_message = "GitHub ARC Helm release should be planned"
  }

  assert {
    condition     = strcontains(local.arc_values, "arm64")
    error_message = "Rendered ARC values should include arm64 nodeSelector"
  }
}

run "validate_eks_azdo_keda_gitops_mode" {
  command = plan

  variables {
    project_name       = "eksazdo"
    eks_cluster_name   = "test-eks"
    create_irsa_role   = false
    enable_helm_deploy = false
    runner_platform    = "azure-devops-agent"
    runner_url         = "https://dev.azure.com/example-org"
    min_runners        = 0
    max_runners        = 5
  }

  assert {
    condition     = strcontains(local.azdo_keda_manifest, "ScaledJob")
    error_message = "Azure DevOps on EKS should render a KEDA ScaledJob manifest"
  }
}

run "reject_unacknowledged_privileged_dind" {
  command = plan

  variables {
    project_name          = "eksbad"
    eks_cluster_name      = "test-eks"
    create_irsa_role      = false
    runner_platform       = "github-runner"
    runner_url            = "https://github.com/example-org"
    container_mode        = "dind"
    allow_privileged_dind = false
  }

  expect_failures = [
    terraform_data.validate_compatibility,
  ]
}
