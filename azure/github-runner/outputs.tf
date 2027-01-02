output "resource_group_name" {
  description = "Name of the resource group"
  value       = azurerm_resource_group.runner.name
}

output "vmss_id" {
  description = "ID of the VM Scale Set"
  value       = module.github_runner_vmss.vmss_id
}

output "vmss_name" {
  description = "Name of the VM Scale Set"
  value       = module.github_runner_vmss.vmss_name
}

output "vmss_principal_id" {
  description = "Principal ID of the VMSS system-assigned managed identity (grant Key Vault Secrets User here)"
  value       = module.github_runner_vmss.vmss_principal_id
}

output "vnet_id" {
  description = "ID of the Virtual Network"
  value       = local.vnet_id
}

output "ssh_private_key" {
  description = "SSH private key for VM access (keep secure!)"
  value       = tls_private_key.runner.private_key_pem
  sensitive   = true
}

output "runner_info" {
  description = "GitHub runner information"
  value = {
    github_url    = var.github_url
    runner_labels = var.runner_labels
    docker_image  = var.docker_image
    vm_sku        = var.vm_sku
    spot_enabled  = var.use_spot_instances
  }
}
