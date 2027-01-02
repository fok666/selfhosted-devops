terraform {
  required_version = ">= 1.5.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = ">= 5.0, < 6.0"
    }
  }
}

resource "azurerm_linux_virtual_machine_scale_set" "vmss" {
  name                = var.vmss_name
  resource_group_name = var.resource_group_name
  location            = var.location
  sku                 = var.vm_sku
  instances           = var.default_instances
  admin_username      = var.admin_username
  upgrade_mode        = var.upgrade_mode

  # Spot instance configuration
  priority        = var.use_spot_instances ? "Spot" : "Regular"
  eviction_policy = var.use_spot_instances ? "Delete" : null
  max_bid_price   = var.use_spot_instances ? var.spot_max_price : null

  # Zones for high availability
  zones = var.zones

  # SSH key authentication
  admin_ssh_key {
    username   = var.admin_username
    public_key = var.ssh_public_key
  }

  # Source image
  source_image_reference {
    publisher = var.source_image_reference.publisher
    offer     = var.source_image_reference.offer
    sku       = var.source_image_reference.sku
    version   = var.source_image_reference.version
  }

  # OS disk configuration
  os_disk {
    caching                          = "ReadWrite"
    storage_account_type             = var.os_disk_type
    disk_size_gb                     = var.os_disk_size_gb
    disk_encryption_set_id           = var.disk_encryption_set_id
    secure_vm_disk_encryption_set_id = var.secure_vm_disk_encryption_set_id
  }

  # Network configuration
  network_interface {
    name                           = "${var.vmss_name}-nic"
    primary                        = true
    accelerated_networking_enabled = var.enable_accelerated_networking

    ip_configuration {
      name                                   = "internal"
      primary                                = true
      subnet_id                              = var.subnet_id
      load_balancer_backend_address_pool_ids = var.load_balancer_backend_address_pool_ids
    }
  }

  # Optional health probe (required when automatic_instance_repair is enabled)
  health_probe_id = var.health_probe_id

  # Custom data (cloud-init)
  custom_data = base64encode(var.custom_data)

  # Automatic instance repairs (requires health probe)
  dynamic "automatic_instance_repair" {
    for_each = var.health_probe_id != null ? [1] : []
    content {
      enabled      = true
      grace_period = "PT10M"
    }
  }

  # Scale-in policy (disable force_deletion so graceful drain/eviction hooks can run)
  scale_in {
    rule                   = "OldestVM"
    force_deletion_enabled = false
  }

  # Boot diagnostics
  boot_diagnostics {
    storage_account_uri = null # Use managed storage
  }

  # Automatic OS upgrades disabled for custom images
  automatic_os_upgrade_policy {
    automatic_rollback_enabled   = true
    automatic_os_upgrade_enabled = false
  }

  # Rolling upgrade policy (if upgrade_mode is "Rolling")
  dynamic "rolling_upgrade_policy" {
    for_each = var.upgrade_mode == "Rolling" ? [1] : []
    content {
      max_batch_instance_percent              = 20
      max_unhealthy_instance_percent          = 20
      max_unhealthy_upgraded_instance_percent = 20
      pause_time_between_batches              = "PT2M"
    }
  }

  # Identity for accessing Azure resources
  identity {
    type = "SystemAssigned"
  }

  tags = merge(
    var.tags,
    {
      ManagedBy    = "Terraform"
      SpotInstance = var.use_spot_instances ? "true" : "false"
    }
  )

  lifecycle {
    ignore_changes = [instances]
  }
}

# Autoscale settings
resource "azurerm_monitor_autoscale_setting" "vmss_autoscale" {
  name                = "${var.vmss_name}-autoscale"
  resource_group_name = var.resource_group_name
  location            = var.location
  target_resource_id  = azurerm_linux_virtual_machine_scale_set.vmss.id

  profile {
    name = "defaultProfile"

    capacity {
      default = var.default_instances
      minimum = var.min_instances
      maximum = var.max_instances
    }

    # Scale out when CPU > 75%
    rule {
      metric_trigger {
        metric_name        = "Percentage CPU"
        metric_resource_id = azurerm_linux_virtual_machine_scale_set.vmss.id
        time_grain         = "PT1M"
        statistic          = "Average"
        time_window        = "PT5M"
        time_aggregation   = "Average"
        operator           = "GreaterThan"
        threshold          = 75
      }

      scale_action {
        direction = "Increase"
        type      = "ChangeCount"
        value     = "1"
        cooldown  = "PT5M"
      }
    }

    # Scale in when CPU < 25%
    rule {
      metric_trigger {
        metric_name        = "Percentage CPU"
        metric_resource_id = azurerm_linux_virtual_machine_scale_set.vmss.id
        time_grain         = "PT1M"
        statistic          = "Average"
        time_window        = "PT10M"
        time_aggregation   = "Average"
        operator           = "LessThan"
        threshold          = 25
      }

      scale_action {
        direction = "Decrease"
        type      = "ChangeCount"
        value     = "1"
        cooldown  = "PT10M"
      }
    }
  }

  notification {
    email {
      send_to_subscription_administrator    = false
      send_to_subscription_co_administrator = false
    }
  }

  tags = var.tags
}

# Azure Monitor Agent (AMA) extension for centralized logging (replaces retired OMS agent)
resource "azurerm_virtual_machine_scale_set_extension" "azure_monitor_agent" {
  count                        = var.enable_azure_monitor_agent ? 1 : 0
  name                         = "AzureMonitorLinuxAgent"
  virtual_machine_scale_set_id = azurerm_linux_virtual_machine_scale_set.vmss.id
  publisher                    = "Microsoft.Azure.Monitor"
  type                         = "AzureMonitorLinuxAgent"
  type_handler_version         = "1.33"
  auto_upgrade_minor_version   = true
  automatic_upgrade_enabled    = true
}

# Data Collection Rule (required for AMA to ship syslog/runner logs to Log Analytics)
resource "azurerm_monitor_data_collection_rule" "vmss_syslog" {
  count               = var.enable_azure_monitor_agent && var.log_analytics_workspace_id != "" ? 1 : 0
  name                = "${var.vmss_name}-dcr"
  resource_group_name = var.resource_group_name
  location            = var.location

  destinations {
    log_analytics {
      workspace_resource_id = var.log_analytics_workspace_id
      name                  = "log-analytics-dest"
    }
  }

  data_flow {
    streams      = ["Microsoft-Syslog"]
    destinations = ["log-analytics-dest"]
  }

  data_sources {
    syslog {
      facility_names = ["daemon", "syslog", "user", "local0"]
      log_levels     = ["Info", "Notice", "Warning", "Error", "Critical", "Alert", "Emergency"]
      name           = "syslog-datasource"
      streams        = ["Microsoft-Syslog"]
    }
  }

  tags = var.tags
}

resource "azurerm_monitor_data_collection_rule_association" "vmss_syslog" {
  count                   = var.enable_azure_monitor_agent && var.log_analytics_workspace_id != "" ? 1 : 0
  name                    = "${var.vmss_name}-dcr-assoc"
  target_resource_id      = azurerm_linux_virtual_machine_scale_set.vmss.id
  data_collection_rule_id = azurerm_monitor_data_collection_rule.vmss_syslog[0].id
}
