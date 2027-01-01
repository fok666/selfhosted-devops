mock_provider "azurerm" {}
mock_provider "helm" {}

run "validate_aks_github_arc_workload_identity" {
  command = plan

  variables {
    project_name            = "akstest"
    location                = "East US"
    aks_cluster_name        = "test-aks"
    aks_resource_group_name = "test-aks-rg"
    aks_oidc_issuer_url     = "https://eastus.oic.prod-aks.azure.com/00000000-0000-0000-0000-000000000000/11111111-1111-1111-1111-111111111111/"
    runner_platform         = "github-runner"
    runner_url              = "https://github.com/example-org/example-repo"
    architecture            = "arm64"
    container_mode          = "kubernetes"
    min_runners             = 0
    max_runners             = 10
  }

  assert {
    condition     = length(azurerm_user_assigned_identity.runner) == 1
    error_message = "Workload Identity should be planned when create_workload_identity = true"
  }

  assert {
    condition     = length(helm_release.github_arc) == 1
    error_message = "GitHub ARC Helm release should be planned"
  }

  assert {
    condition     = strcontains(local.arc_values, "azure.workload.identity/use")
    error_message = "Rendered ARC values should include Azure Workload Identity pod label"
  }
}

run "validate_aks_gitlab_gitops_mode" {
  command = plan

  variables {
    project_name             = "aksgl"
    aks_cluster_name         = "test-aks"
    create_workload_identity = false
    enable_helm_deploy       = false
    runner_platform          = "gitlab-runner"
    runner_url               = "https://gitlab.com"
    min_runners              = 0
    max_runners              = 8
  }

  assert {
    condition     = strcontains(local.gitlab_values, "runners.kubernetes")
    error_message = "GitLab Runner on AKS should render Kubernetes executor config"
  }
}

run "reject_unacknowledged_privileged_dind" {
  command = plan

  variables {
    project_name             = "aksbad"
    aks_cluster_name         = "test-aks"
    create_workload_identity = false
    runner_platform          = "github-runner"
    runner_url               = "https://github.com/example-org"
    container_mode           = "dind"
    allow_privileged_dind    = false
  }

  expect_failures = [
    terraform_data.validate_compatibility,
  ]
}
