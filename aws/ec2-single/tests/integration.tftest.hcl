mock_provider "aws" {}

run "validate_github_arm64_single_ec2" {
  command = plan

  variables {
    project_name    = "ec2test"
    aws_region      = "us-east-1"
    runner_platform = "github-runner"
    runner_url      = "https://github.com/example-org/example-repo"
    runner_token    = "test-token-123456"
    architecture    = "arm64"
    instance_type   = "t4g.medium"
    ami_id          = "ami-0123456789abcdef0"
    subnet_id       = "subnet-12345678"
    vpc_id          = "vpc-12345678"
  }

  assert {
    condition     = aws_instance.runner.instance_type == "t4g.medium"
    error_message = "Single EC2 instance should use t4g.medium for ARM64"
  }

  assert {
    condition     = aws_instance.runner.metadata_options[0].http_tokens == "required"
    error_message = "IMDSv2 must be required by default"
  }
}

run "validate_azdo_spot_amd64" {
  command = plan

  variables {
    project_name       = "ec2azdo"
    runner_platform    = "azure-devops-agent"
    runner_url         = "https://dev.azure.com/example-org"
    runner_token       = "test-pat-123456"
    architecture       = "amd64"
    instance_type      = "t3.medium"
    use_spot_instances = true
    ami_id             = "ami-0123456789abcdef0"
    subnet_id          = "subnet-12345678"
    vpc_id             = "vpc-12345678"
  }

  assert {
    condition     = strcontains(local.effective_image, "azure-devops-agent")
    error_message = "Default image should match azure-devops-agent"
  }
}

run "reject_mismatched_architecture" {
  command = plan

  variables {
    project_name    = "ec2bad"
    runner_platform = "gitlab-runner"
    runner_url      = "https://gitlab.com"
    runner_token    = "glrt-test-123456"
    architecture    = "amd64"
    instance_type   = "t4g.large"
    ami_id          = "ami-0123456789abcdef0"
    subnet_id       = "subnet-12345678"
    vpc_id          = "vpc-12345678"
  }

  expect_failures = [
    terraform_data.validate_compatibility,
  ]
}
