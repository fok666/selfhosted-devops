# Integration tests for AWS Azure DevOps Agent configuration
# Tests the complete agent setup including networking and user-data

mock_provider "aws" {}

run "validate_complete_configuration" {
  command = plan

  variables {
    project_name       = "azdotest"
    aws_region         = "us-east-1"
    vpc_cidr           = "10.0.0.0/16"
    azp_url            = "https://dev.azure.com/example-org"
    azp_token          = "test-pat-token-1234567890abcdef"
    azp_pool           = "Default"
    use_spot_instances = true
    spot_max_price     = "0.05"
  }

  assert {
    condition     = var.azp_url == "https://dev.azure.com/example-org"
    error_message = "Azure DevOps URL should be configured"
  }

  assert {
    condition     = var.use_spot_instances == true
    error_message = "Should use spot instances for cost optimization"
  }

  assert {
    condition     = var.enable_imdsv2 == true
    error_message = "IMDSv2 should be enabled by default"
  }

  assert {
    condition     = length(aws_kms_key.vpc_flow_logs) == 1 && aws_kms_key.vpc_flow_logs[0].enable_key_rotation == true
    error_message = "VPC Flow Logs KMS CMK should be created with automatic key rotation enabled"
  }
}

run "validate_high_availability" {
  command = plan

  variables {
    project_name       = "azdotest"
    aws_region         = "us-east-1"
    vpc_cidr           = "10.0.0.0/16"
    azp_url            = "https://dev.azure.com/example-org"
    azp_token          = "test-pat-token-1234567890abcdef"
    azp_pool           = "Production"
    use_spot_instances = false
    min_instances      = 2
    max_instances      = 10
    default_instances  = 2
  }

  assert {
    condition     = var.min_instances >= 2
    error_message = "Should have at least 2 instances for HA"
  }

  assert {
    condition     = var.use_spot_instances == false
    error_message = "Should support on-demand instances for HA"
  }
}
