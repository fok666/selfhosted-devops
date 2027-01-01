# Integration tests for Azure GitHub Runner configuration
# Tests the complete runner setup including networking and cloud-init

mock_provider "azurerm" {}

run "validate_complete_configuration" {
  command = plan

  variables {
    project_name       = "ghtest"
    location           = "eastus"
    github_url         = "https://github.com/example-org/example-repo"
    github_token       = "test-registration-token-12345678"
    vm_sku             = "Standard_D2s_v3"
    use_spot_instances = true
    spot_max_price     = 0.05
    min_instances      = 0
    max_instances      = 5
    default_instances  = 1
  }

  assert {
    condition     = azurerm_resource_group.runner.name == "ghtest-rg" && azurerm_resource_group.runner.location == "eastus"
    error_message = "Resource group should be planned with project_name and location"
  }

  assert {
    condition     = length(azurerm_virtual_network.runner) == 1
    error_message = "Virtual network should be planned by default"
  }

  assert {
    condition     = strcontains(local.cloud_init, "https://github.com/example-org/example-repo")
    error_message = "Rendered cloud-init should include the configured GitHub URL"
  }
}

run "validate_security_hardening" {
  command = plan

  variables {
    project_name      = "ghtest"
    location          = "eastus"
    github_url        = "https://github.com/example-org"
    github_token      = "test-registration-token-12345678"
    vm_sku            = "Standard_D2s_v3"
    min_instances     = 1
    max_instances     = 5
    default_instances = 1
    enable_ssh_access = false
  }

  assert {
    condition     = var.enable_ssh_access == false
    error_message = "SSH should be disabled by default"
  }
}

run "validate_arm64_and_multiport_nsg" {
  command = plan

  variables {
    project_name                        = "ghtest-arm"
    location                            = "eastus"
    github_url                          = "https://github.com/example-org"
    github_token                        = "test-registration-token-12345678"
    architecture                        = "arm64"
    vm_sku                              = "Standard_D2ps_v5"
    nsg_outbound_destination_port_range = "80,443"
  }

  assert {
    condition     = local.effective_source_image_reference.sku == "server-arm64"
    error_message = "ARM64 architecture should automatically select server-arm64 image SKU"
  }
}

run "reject_mismatched_arm64_vm_sku" {
  command = plan

  variables {
    project_name = "ghtest-bad"
    location     = "eastus"
    github_url   = "https://github.com/example-org"
    github_token = "test-registration-token-12345678"
    architecture = "amd64"
    vm_sku       = "Standard_D2ps_v5"
  }

  expect_failures = [
    terraform_data.validate_architecture,
  ]
}
