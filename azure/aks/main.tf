terraform {
  required_version = ">= 1.5.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 5.16"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.17"
    }
  }
}

provider "azurerm" {
  features {}
}

locals {
  release_name         = "${var.project_name}-${var.runner_platform}"
  service_account_name = "${local.release_name}-sa"

  default_images = {
    "github-runner"      = "ghcr.io/fok666/github-selfhosted-runner:latest-k8s"
    "gitlab-runner"      = "ghcr.io/fok666/gitlab-selfhosted-runner:latest-k8s"
    "azure-devops-agent" = "ghcr.io/fok666/azure-devops-agent:latest-k8s"
  }

  effective_image = var.docker_image != "" ? var.docker_image : local.default_images[var.runner_platform]

  arc_container_mode = var.container_mode == "kubernetes" ? {
    containerMode = {
      type = "kubernetes"
      kubernetesModeWorkVolumeClaim = {
        accessModes      = ["ReadWriteOnce"]
        storageClassName = var.storage_class_name
        resources = {
          requests = { storage = "10Gi" }
        }
      }
    }
    } : var.container_mode == "dind" ? {
    containerMode = {
      type = "dind"
    }
  } : {}

  arc_values = yamlencode(merge({
    githubConfigUrl    = var.runner_url
    githubConfigSecret = var.kubernetes_secret_name
    runnerScaleSetName = local.release_name
    minRunners         = var.min_runners
    maxRunners         = var.max_runners
    template = {
      metadata = {
        labels = var.create_workload_identity ? {
          "azure.workload.identity/use" = "true"
        } : {}
      }
      spec = {
        serviceAccountName = local.service_account_name
        nodeSelector = {
          "kubernetes.io/os"   = "linux"
          "kubernetes.io/arch" = var.architecture
        }
        securityContext = {
          fsGroup = 1000
        }
        containers = [{
          name            = "runner"
          image           = local.effective_image
          imagePullPolicy = "IfNotPresent"
          resources = {
            requests = { cpu = "500m", memory = "1Gi" }
            limits   = { cpu = "2", memory = "4Gi" }
          }
        }]
      }
    }
  }, local.arc_container_mode))

  gitlab_values = yamlencode({
    gitlabUrl                     = var.runner_url
    secret                        = var.kubernetes_secret_name
    concurrent                    = var.max_runners
    checkInterval                 = 10
    terminationGracePeriodSeconds = 3600
    rbac = {
      create = true
    }
    serviceAccount = {
      create = true
      name   = local.service_account_name
      annotations = var.create_workload_identity ? {
        "azure.workload.identity/client-id" = azurerm_user_assigned_identity.runner[0].client_id
      } : {}
    }
    metrics = {
      enabled  = var.enable_runner_monitoring
      portName = "metrics"
      port     = 9252
    }
    runners = {
      config = <<-EOT
        [[runners]]
          [runners.kubernetes]
            namespace = "${var.kubernetes_namespace}"
            image = "${local.effective_image}"
            privileged = ${var.container_mode == "dind"}
            allow_privilege_escalation = ${var.container_mode == "dind"}
            [runners.kubernetes.node_selector]
              "kubernetes.io/os" = "linux"
              "kubernetes.io/arch" = "${var.architecture}"
      EOT
    }
  })

  azdo_keda_manifest = yamlencode({
    apiVersion = "keda.sh/v1alpha1"
    kind       = "ScaledJob"
    metadata = {
      name      = local.release_name
      namespace = var.kubernetes_namespace
    }
    spec = {
      minReplicaCount = var.min_runners
      maxReplicaCount = var.max_runners
      pollingInterval = 15
      triggers = [{
        type = "azure-pipelines"
        metadata = {
          poolName               = var.azp_pool
          organizationURLFromEnv = "AZP_URL"
        }
        authenticationRef = {
          name = "${local.release_name}-auth"
        }
      }]
      jobTargetRef = {
        backoffLimit = 0
        template = {
          metadata = {
            labels = var.create_workload_identity ? {
              "azure.workload.identity/use" = "true"
            } : {}
          }
          spec = {
            serviceAccountName = local.service_account_name
            restartPolicy      = "Never"
            nodeSelector = {
              "kubernetes.io/os"   = "linux"
              "kubernetes.io/arch" = var.architecture
            }
            containers = [{
              name            = "azdo-agent"
              image           = local.effective_image
              imagePullPolicy = "IfNotPresent"
              env = [
                {
                  name = "AZP_URL"
                  valueFrom = {
                    secretKeyRef = { name = var.kubernetes_secret_name, key = "AZP_URL" }
                  }
                },
                {
                  name = "AZP_TOKEN"
                  valueFrom = {
                    secretKeyRef = { name = var.kubernetes_secret_name, key = "AZP_TOKEN" }
                  }
                },
                { name = "AZP_POOL", value = var.azp_pool },
                { name = "AZP_AGENT_ONCE", value = "true" }
              ]
              securityContext = {
                privileged               = false
                allowPrivilegeEscalation = false
              }
            }]
          }
        }
      }
    }
  })
}

# Enforce safe, compatible AKS runner configurations at plan time
resource "terraform_data" "validate_compatibility" {
  lifecycle {
    precondition {
      condition     = var.container_mode != "dind" || var.allow_privileged_dind
      error_message = "container_mode = 'dind' requires privileged containers on AKS nodes. Set allow_privileged_dind = true explicitly (and isolate onto tainted CI nodes) or switch to container_mode = 'kubernetes' / 'none'."
    }

    precondition {
      condition     = !var.create_workload_identity || (var.aks_oidc_issuer_url != "" && var.aks_resource_group_name != "")
      error_message = "aks_oidc_issuer_url and aks_resource_group_name are required when create_workload_identity = true."
    }

    precondition {
      condition     = var.max_runners >= var.min_runners
      error_message = "max_runners must be greater than or equal to min_runners."
    }
  }
}

# User-Assigned Managed Identity + Federated Identity Credential for AKS Workload Identity
resource "azurerm_user_assigned_identity" "runner" {
  count               = var.create_workload_identity ? 1 : 0
  name                = "${local.release_name}-mi"
  resource_group_name = var.aks_resource_group_name
  location            = var.location

  tags = merge(var.tags, {
    ClusterName    = var.aks_cluster_name
    RunnerPlatform = var.runner_platform
    ManagedBy      = "Terraform"
  })

  depends_on = [terraform_data.validate_compatibility]
}

resource "azurerm_federated_identity_credential" "runner" {
  count                     = var.create_workload_identity ? 1 : 0
  name                      = "${local.release_name}-fic"
  user_assigned_identity_id = azurerm_user_assigned_identity.runner[0].id
  audience                  = ["api://AzureADTokenExchange"]
  issuer                    = var.aks_oidc_issuer_url
  subject                   = "system:serviceaccount:${var.kubernetes_namespace}:${local.service_account_name}"
}

resource "azurerm_role_assignment" "blob_cache" {
  count                = var.create_workload_identity && var.cache_storage_account_id != "" ? 1 : 0
  scope                = var.cache_storage_account_id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.runner[0].principal_id
}

# Deploy GitHub Actions ARC scale set via Helm when enabled
resource "helm_release" "github_arc" {
  count            = var.enable_helm_deploy && var.runner_platform == "github-runner" ? 1 : 0
  name             = local.release_name
  namespace        = var.kubernetes_namespace
  create_namespace = true
  repository       = "oci://ghcr.io/actions/actions-runner-controller-charts"
  chart            = "gha-runner-scale-set"
  values           = [local.arc_values]

  depends_on = [terraform_data.validate_compatibility]
}

# Deploy GitLab Runner via official Helm chart when enabled
resource "helm_release" "gitlab_runner" {
  count            = var.enable_helm_deploy && var.runner_platform == "gitlab-runner" ? 1 : 0
  name             = local.release_name
  namespace        = var.kubernetes_namespace
  create_namespace = true
  repository       = "https://charts.gitlab.io"
  chart            = "gitlab-runner"
  values           = [local.gitlab_values]

  depends_on = [terraform_data.validate_compatibility]
}
