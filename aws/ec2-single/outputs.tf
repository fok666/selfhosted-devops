output "instance_id" {
  description = "EC2 instance ID"
  value       = aws_instance.runner.id
}

output "private_ip" {
  description = "Private IP address of the runner instance"
  value       = aws_instance.runner.private_ip
}

output "security_group_id" {
  description = "Security group ID attached to the runner instance"
  value       = aws_security_group.runner.id
}

output "iam_role_arn" {
  description = "IAM role ARN attached to the runner instance"
  value       = aws_iam_role.runner.arn
}

output "runner_image" {
  description = "Effective runner Docker image"
  value       = local.effective_image
}
