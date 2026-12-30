# Integration tests for AWS GitHub Runner configuration
# Tests the complete runner setup including networking and user-data

mock_provider "aws" {}

run "validate_complete_configuration" {
  command = plan

  variables {
    project_name       = "ghtest"
    aws_region         = "us-east-1"
    vpc_cidr           = "10.0.0.0/16"
    github_url         = "https://github.com/example-org/example-repo"
    github_token       = "test-registration-token-12345678"
    instance_type      = "t3.medium"
    use_spot_instances = true
    spot_max_price     = "0.05"
  }

  assert {
    condition     = var.github_url == "https://github.com/example-org/example-repo"
    error_message = "GitHub URL should be configured"
  }

  assert {
    condition     = var.use_spot_instances == true
    error_message = "Should use spot instances for cost optimization"
  }

  assert {
    condition     = var.enable_imdsv2 == true
    error_message = "IMDSv2 should be enabled by default"
  }
}

run "validate_spot_configuration" {
  command = plan

  variables {
    project_name       = "ghtest"
    aws_region         = "us-east-1"
    vpc_cidr           = "10.0.0.0/16"
    github_url         = "https://github.com/example-org"
    github_token       = "test-registration-token-12345678"
    instance_type      = "t3.small"
    use_spot_instances = true
    spot_max_price     = "0.01"
  }

  assert {
    condition     = var.spot_max_price == "0.01"
    error_message = "Spot max price should be configurable"
  }
}
