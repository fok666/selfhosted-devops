/**
 * Lightweight, zero-dependency syntax highlighter for Dockerfile, Bash,
 * Terraform HCL (.tfvars), and CI YAML outputs.
 *
 * Always escapes HTML first and uses single-pass token regexes so inserted
 * <span> tags are never re-matched and `el.textContent` remains identical to
 * the raw generated text.
 */

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function wrap(cls, text) {
  return `<span class="hl-${cls}">${text}</span>`;
}

const DOCKERFILE_INSTRUCTIONS = new Set([
  'FROM', 'ARG', 'ENV', 'LABEL', 'RUN', 'WORKDIR', 'COPY', 'ADD',
  'USER', 'ENTRYPOINT', 'CMD', 'EXPOSE', 'VOLUME', 'HEALTHCHECK',
  'SHELL', 'STOPSIGNAL', 'ONBUILD'
]);

function highlightInlineShell(escaped) {
  // Single-pass tokenizer for strings, variables, placeholders, flags, continuations
  const re = /(&quot;[^&]*?&quot;|"[^"]*?"|'[^']*?'|\$\{[^}]+\}|\$[A-Za-z_][A-Za-z0-9_]*|&lt;REPLACE[^&]*?&gt;|--?[a-zA-Z0-9][a-zA-Z0-9-]*|\\$)/g;
  return escaped.replace(re, (match) => {
    if (match.startsWith('&lt;REPLACE')) return wrap('placeholder', match);
    if (match.startsWith('"') || match.startsWith("'")) return wrap('string', match);
    if (match.startsWith('$')) return wrap('var', match);
    if (match.startsWith('-')) return wrap('flag', match);
    if (match === '\\') return wrap('punct', match);
    return match;
  });
}

function highlightDockerfile(code) {
  let inHeredoc = false;
  let heredocEnd = '';

  return String(code)
    .split('\n')
    .map((rawLine) => {
      const escaped = escapeHtml(rawLine);

      if (inHeredoc) {
        if (rawLine.trim() === heredocEnd) {
          inHeredoc = false;
          heredocEnd = '';
          return wrap('keyword', escaped);
        }
        if (/^\s*#/.test(rawLine)) return wrap('comment', escaped);
        return highlightInlineShell(escaped);
      }

      if (/^\s*#/.test(rawLine)) {
        return wrap('comment', escaped);
      }

      const heredocMatch = rawLine.match(/<<-?'?([A-Z0-9_]+)'?/);
      if (heredocMatch) {
        inHeredoc = true;
        heredocEnd = heredocMatch[1];
      }

      const instrMatch = escaped.match(/^(\s*)([A-Z]+)(\s+)(.*)$/);
      if (instrMatch && DOCKERFILE_INSTRUCTIONS.has(instrMatch[2])) {
        const [, indent, instr, space, rest] = instrMatch;
        return `${indent}${wrap('keyword', instr)}${space}${highlightInlineShell(rest)}`;
      }

      return highlightInlineShell(escaped);
    })
    .join('\n');
}

function highlightBash(code) {
  return String(code)
    .split('\n')
    .map((rawLine) => {
      const escaped = escapeHtml(rawLine);
      if (/^\s*#/.test(rawLine)) return wrap('comment', escaped);

      const cmdMatch = escaped.match(/^(\s*)(docker|terraform|cd|git|curl|trivy|syft|cosign)(\b.*)$/);
      if (cmdMatch) {
        const [, indent, cmd, rest] = cmdMatch;
        return `${indent}${wrap('keyword', cmd)}${highlightInlineShell(rest)}`;
      }
      return highlightInlineShell(escaped);
    })
    .join('\n');
}

function highlightHcl(code) {
  return String(code)
    .split('\n')
    .map((rawLine) => {
      const escaped = escapeHtml(rawLine);
      if (/^\s*#/.test(rawLine)) return wrap('comment', escaped);

      const assignMatch = escaped.match(/^(\s*)([a-zA-Z_][a-zA-Z0-9_]*)(\s*=\s*)(.*)$/);
      if (!assignMatch) return escaped;

      const [, indent, key, eq, rhs] = assignMatch;
      // Split inline trailing comment outside quotes
      let valuePart = rhs;
      let commentPart = '';
      const commentIdx = rhs.search(/\s+#/);
      if (commentIdx !== -1) {
        valuePart = rhs.slice(0, commentIdx);
        commentPart = wrap('comment', rhs.slice(commentIdx));
      }

      const styledVal = valuePart.replace(
        /("[^"]*"|\b(?:true|false)\b|-?\b\d+\b)/g,
        (tok) => {
          if (tok.startsWith('"')) {
            if (tok.includes('&lt;REPLACE') || tok.includes('&lt;your-')) {
              return wrap('placeholder', tok);
            }
            return wrap('string', tok);
          }
          if (tok === 'true' || tok === 'false') return wrap('bool', tok);
          return wrap('number', tok);
        }
      );

      return `${indent}${wrap('key', key)}${wrap('punct', eq)}${styledVal}${commentPart}`;
    })
    .join('\n');
}

function highlightYaml(code) {
  return String(code)
    .split('\n')
    .map((rawLine) => {
      const escaped = escapeHtml(rawLine);
      if (/^\s*#/.test(rawLine)) return wrap('comment', escaped);

      const kvMatch = escaped.match(/^(\s*(?:-\s+)?)([A-Za-z0-9_.-]+)(:)(\s*)(.*)$/);
      if (kvMatch) {
        const [, prefix, key, colon, space, val] = kvMatch;
        const styledVal = val.replace(
          /(\$\{\{[^}]+\}\}|\$\([^)]+\)|\$[A-Za-z_][A-Za-z0-9_]*|'[^']*'|"[^"]*"|\b(?:true|false)\b)/g,
          (tok) => {
            if (tok.startsWith('$')) return wrap('var', tok);
            if (tok.startsWith("'") || tok.startsWith('"')) {
              if (tok.includes('&lt;YOUR_') || tok.includes('&lt;your-')) {
                return wrap('placeholder', tok);
              }
              return wrap('string', tok);
            }
            if (tok === 'true' || tok === 'false') return wrap('bool', tok);
            return tok;
          }
        );
        return `${prefix}${wrap('key', key)}${wrap('punct', colon)}${space}${styledVal}`;
      }

      return highlightInlineShell(escaped);
    })
    .join('\n');
}

function highlightJson(code) {
  return String(code)
    .split('\n')
    .map((rawLine) => {
      const escaped = escapeHtml(rawLine);
      return escaped.replace(
        /("([^"\\]|\\.)*"(?=\s*:))|("([^"\\]|\\.)*")|\b(true|false|null)\b|(-?\b\d+(?:\.\d+)?\b)/g,
        (tok, key, _k, str, _s, bool, num) => {
          if (key) return wrap('key', tok);
          if (str) {
            if (tok.includes('&lt;REPLACE') || tok.includes('&lt;your-')) {
              return wrap('placeholder', tok);
            }
            return wrap('string', tok);
          }
          if (bool) return wrap('bool', tok);
          if (num) return wrap('number', tok);
          return tok;
        }
      );
    })
    .join('\n');
}

/**
 * Highlight code for a supported language ('dockerfile' | 'bash' | 'hcl' | 'yaml' | 'json').
 * Returns safe HTML string suitable for `element.innerHTML`.
 */
export function highlightCode(code, language = 'bash') {
  if (language === 'dockerfile') return highlightDockerfile(code);
  if (language === 'hcl') return highlightHcl(code);
  if (language === 'yaml') return highlightYaml(code);
  if (language === 'json') return highlightJson(code);
  return highlightBash(code);
}
