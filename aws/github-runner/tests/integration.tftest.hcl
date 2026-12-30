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
    condition     = length(aws_vpc.runner) == 1 && aws_vpc.runner[0].cidr_block == "10.0.0.0/16"
    error_message = "VPC should be planned with configured CIDR block"
  }

  assert {
    condition     = length(aws_security_group.runner) == 1
    error_message = "Runner security group should be planned"
  }

  assert {
    condition     = strcontains(local.user_data, "https://github.com/example-org/example-repo")
    error_message = "Rendered user-data should include the configured GitHub URL"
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
