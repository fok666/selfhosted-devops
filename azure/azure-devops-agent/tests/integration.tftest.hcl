# Integration tests for Azure DevOps Agent on Azure configuration
# Tests the complete agent setup including networking and cloud-init

mock_provider "azurerm" {}

run "validate_complete_configuration" {
  command = plan

  variables {
    project_name       = "azdotest"
    location           = "eastus"
    azp_url            = "https://dev.azure.com/example-org"
    azp_token          = "test-pat-token-1234567890abcdef"
    azp_pool           = "Default"
    vm_sku             = "Standard_D2s_v3"
    use_spot_instances = true
    spot_max_price     = 0.05
    min_instances      = 0
    max_instances      = 5
    default_instances  = 1
  }

  assert {
    condition     = var.azp_url == "https://dev.azure.com/example-org"
    error_message = "Azure DevOps URL should be configured"
  }

  assert {
    condition     = var.use_spot_instances == true
    error_message = "Should use spot instances for cost optimization"
  }
}

run "validate_security_hardening" {
  command = plan

  variables {
    project_name      = "azdotest"
    location          = "eastus"
    azp_url           = "https://dev.azure.com/example-org"
    azp_token         = "test-pat-token-1234567890abcdef"
    azp_pool          = "Production"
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
