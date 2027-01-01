# YAML Linting Notes

Project-specific `yamllint` settings live in [`.yamllint`](.yamllint), which sets a 120-character line limit and relaxes checks for embedded shell scripts.

Run linting locally:

```bash
yamllint -c .yamllint kubernetes/ azure/*/cloud-init.yaml
```

## Known False Positives in `azure/*/cloud-init.yaml`

`yamllint` may report `syntax error: could not find expected ':'` inside `azure/*/cloud-init.yaml` where single-quoted bash heredocs write non-YAML config files (such as TOML `[[runners.cache]]` or Fluentd `<source>` blocks) at runtime:

```yaml
cat > /path/to/file << 'HEREDOC'
<source>
  type tail
</source>
HEREDOC
```

Because `yamllint` attempts to parse heredoc contents as YAML, those lines produce false positives even though the cloud-init YAML is valid and passes `terraform validate`.

To lint strictly without those false positives:

- `.pre-commit-config.yaml` excludes `^azure/.*/cloud-init\.yaml$` from `check-yaml`.
- Validate cloud-init templates authoritatively via `terraform validate` and `./scripts/run-tests.sh`.
