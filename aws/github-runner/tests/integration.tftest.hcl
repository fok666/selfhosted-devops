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

  assert {
    condition     = length(aws_kms_key.vpc_flow_logs) == 1 && aws_kms_key.vpc_flow_logs[0].enable_key_rotation == true
    error_message = "VPC Flow Logs KMS CMK should be created with automatic key rotation enabled"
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

run "validate_arm64_and_nat_gateway" {
  command = plan

  variables {
    project_name        = "ghtest-arm"
    aws_region          = "us-east-1"
    github_url          = "https://github.com/example-org"
    github_token        = "test-registration-token-12345678"
    architecture        = "arm64"
    instance_type       = "t4g.large"
    spot_instance_types = ["t4g.large", "t4g.medium"]
    use_spot_instances  = true
    create_nat_gateway  = true
  }

  assert {
    condition     = length(aws_nat_gateway.runner) == 1
    error_message = "NAT Gateway should be planned when create_nat_gateway = true"
  }
}

run "reject_mismatched_arm64_instance_type" {
  command = plan

  variables {
    project_name       = "ghtest-bad"
    aws_region         = "us-east-1"
    github_url         = "https://github.com/example-org"
    github_token       = "test-registration-token-12345678"
    architecture       = "amd64"
    instance_type      = "t4g.large"
    use_spot_instances = false
  }

  expect_failures = [
    terraform_data.validate_architecture,
  ]
}
