terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.17"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

locals {
  release_name         = "${var.project_name}-${var.runner_platform}"
  service_account_name = "${local.release_name}-sa"
  oidc_issuer_hostpath = trimprefix(var.eks_oidc_provider_url, "https://")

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
      annotations = var.create_irsa_role ? {
        "eks.amazonaws.com/role-arn" = aws_iam_role.irsa[0].arn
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

# Enforce safe, compatible EKS runner configurations at plan time
resource "terraform_data" "validate_compatibility" {
  lifecycle {
    precondition {
      condition     = var.container_mode != "dind" || var.allow_privileged_dind
      error_message = "container_mode = 'dind' requires privileged containers on EKS nodes. Set allow_privileged_dind = true explicitly (and isolate onto tainted CI nodes) or switch to container_mode = 'kubernetes' / 'none'."
    }

    precondition {
      condition     = !var.create_irsa_role || (var.eks_oidc_provider_arn != "" && var.eks_oidc_provider_url != "")
      error_message = "eks_oidc_provider_arn and eks_oidc_provider_url are required when create_irsa_role = true."
    }

    precondition {
      condition     = var.max_runners >= var.min_runners
      error_message = "max_runners must be greater than or equal to min_runners."
    }
  }
}

# Least-privilege IRSA IAM role for EKS runner pods (S3 cache + ECR pull)
resource "aws_iam_role" "irsa" {
  count       = var.create_irsa_role ? 1 : 0
  name_prefix = "${local.release_name}-irsa-"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = var.eks_oidc_provider_arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "${local.oidc_issuer_hostpath}:sub" = "system:serviceaccount:${var.kubernetes_namespace}:${local.service_account_name}"
          "${local.oidc_issuer_hostpath}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(var.tags, {
    Name           = "${local.release_name}-irsa"
    ClusterName    = var.eks_cluster_name
    RunnerPlatform = var.runner_platform
    ManagedBy      = "Terraform"
  })

  depends_on = [terraform_data.validate_compatibility]
}

resource "aws_iam_role_policy" "s3_cache" {
  count = var.create_irsa_role && var.cache_s3_bucket_name != "" ? 1 : 0
  name  = "${local.release_name}-s3-cache"
  role  = aws_iam_role.irsa[0].id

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

resource "aws_iam_role_policy_attachment" "ecr_readonly" {
  count      = var.create_irsa_role ? 1 : 0
  role       = aws_iam_role.irsa[0].name
  policy_arn = "arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly"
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
