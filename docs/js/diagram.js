import {
  BASE_IMAGES,
  CLOUD_PROVIDERS,
  COMPONENTS,
  DEPLOYMENT_TARGETS,
  K8S_CONTAINER_MODES,
  RUNNERS,
  SIZING_TIERS
} from './catalog.js';
import {
  estimateMonthlyCost,
  normalizeConfig,
  resolveImageReference
} from './generator.js';

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncate(str, max = 38) {
  const s = String(str ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

const THEMES = {
  light: {
    bg: '#f8fafc',
    outerBorder: '#cbd5e1',
    headerBg: '#1b2a38',
    headerText: '#ffffff',
    headerSub: '#cbd5e1',
    headerPillBg: '#2b3e50',
    headerPillBorder: '#475569',
    headerPillText: '#e2e8f0',

    railBg: '#f1f5f9',
    railBorder: '#cbd5e1',
    railLabel: '#475569',

    cardBg: '#ffffff',
    cardBorder: '#94a3b8',
    cardTitle: '#0f172a',
    cardSub: '#475569',
    cardMuted: '#64748b',

    extBg: '#ffffff',
    extBorder: '#2c5967',
    extAccent: '#2c5967',

    envBg: '#f0f6f8',
    envBorder: '#2c5967',
    envTabBg: '#2c5967',
    envTabText: '#ffffff',

    netBg: '#ffffff',
    netBorder: '#1d4ed8',
    netTabBg: '#1d4ed8',
    netTabText: '#ffffff',

    edgeBg: '#fffbeb',
    edgeBorder: '#d97706',
    edgeTitle: '#92400e',
    edgeSub: '#78350f',

    layer1Bg: '#f0f9ff',
    layer1Border: '#0284c7',
    layer1TagBg: '#0369a1',
    layer1TagText: '#ffffff',

    layer2Bg: '#eef2ff',
    layer2Border: '#4338ca',
    layer2TagBg: '#3730a3',
    layer2TagText: '#ffffff',

    subBoxBg: '#ffffff',
    subBoxBorder: '#cbd5e1',

    baseBg: '#1e293b',
    baseBorder: '#0f172a',
    basePillarBg: '#293548',
    basePillarBorder: '#475569',
    baseTitle: '#f8fafc',
    baseSub: '#cbd5e1',
    baseTagBg: '#0f172a',
    baseTagText: '#94a3b8',

    secBg: '#fef2f2',
    secBorder: '#dc2626',
    secText: '#b91c1c',

    okBg: '#ecfdf5',
    okBorder: '#16a34a',
    okText: '#15803d',

    warnBg: '#fffbeb',
    warnBorder: '#d97706',
    warnText: '#b45309',

    mutedBg: '#f1f5f9',
    mutedBorder: '#cbd5e1',
    mutedText: '#64748b',

    pillBg: '#e2e8f0',
    pillText: '#1e293b',

    arrowMain: '#1d4ed8',
    arrowCtrl: '#475569',
    arrowSec: '#b91c1c',
    arrowLabelBg: '#f8fafc',
    arrowLabelText: '#334155',

    legendBg: '#ffffff',
    legendBorder: '#cbd5e1',
    legendText: '#334155'
  },
  dark: {
    bg: '#0d1117',
    outerBorder: '#30363d',
    headerBg: '#161b22',
    headerText: '#f0f6fc',
    headerSub: '#8b949e',
    headerPillBg: '#21262d',
    headerPillBorder: '#30363d',
    headerPillText: '#c9d1d9',

    railBg: '#121820',
    railBorder: '#30363d',
    railLabel: '#8b949e',

    cardBg: '#161b22',
    cardBorder: '#30363d',
    cardTitle: '#e6edf3',
    cardSub: '#9ca3af',
    cardMuted: '#8b949e',

    extBg: '#161b22',
    extBorder: '#388bfd',
    extAccent: '#58a6ff',

    envBg: '#0f1722',
    envBorder: '#2f81f7',
    envTabBg: '#1f6feb',
    envTabText: '#ffffff',

    netBg: '#131b26',
    netBorder: '#58a6ff',
    netTabBg: '#1f6feb',
    netTabText: '#ffffff',

    edgeBg: '#231d12',
    edgeBorder: '#d29922',
    edgeTitle: '#e3b341',
    edgeSub: '#c9a45c',

    layer1Bg: '#101f2d',
    layer1Border: '#38bdf8',
    layer1TagBg: '#0369a1',
    layer1TagText: '#f0f9ff',

    layer2Bg: '#171930',
    layer2Border: '#818cf8',
    layer2TagBg: '#4338ca',
    layer2TagText: '#eef2ff',

    subBoxBg: '#161b22',
    subBoxBorder: '#30363d',

    baseBg: '#161b22',
    baseBorder: '#484f58',
    basePillarBg: '#1f2630',
    basePillarBorder: '#30363d',
    baseTitle: '#f0f6fc',
    baseSub: '#8b949e',
    baseTagBg: '#0d1117',
    baseTagText: '#8b949e',

    secBg: '#2a1618',
    secBorder: '#f85149',
    secText: '#ff7b72',

    okBg: '#12261a',
    okBorder: '#3fb950',
    okText: '#56d364',

    warnBg: '#282012',
    warnBorder: '#d29922',
    warnText: '#e3b341',

    mutedBg: '#1c2128',
    mutedBorder: '#30363d',
    mutedText: '#8b949e',

    pillBg: '#21262d',
    pillText: '#c9d1d9',

    arrowMain: '#58a6ff',
    arrowCtrl: '#8b949e',
    arrowSec: '#f85149',
    arrowLabelBg: '#0d1117',
    arrowLabelText: '#c9d1d9',

    legendBg: '#161b22',
    legendBorder: '#30363d',
    legendText: '#8b949e'
  }
};

function renderBadge(x, y, text, bg, border, color, fontSize = 9.5) {
  const w = Math.max(44, Math.round(text.length * (fontSize * 0.62) + 14));
  return `
    <g>
      <rect x="${x}" y="${y}" width="${w}" height="18" rx="4" fill="${bg}" stroke="${border}" stroke-width="1"/>
      <text x="${x + w / 2}" y="${y + 12.2}" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="${fontSize}" font-weight="700" fill="${color}">${esc(text)}</text>
    </g>
  `;
}

function renderTabHeader(x, y, text, bg, color) {
  const w = Math.max(96, Math.round(text.length * 6.3 + 20));
  return `
    <g>
      <rect x="${x}" y="${y}" width="${w}" height="20" rx="4" fill="${bg}"/>
      <text x="${x + 10}" y="${y + 13.5}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="0.04em" fill="${color}">${esc(text)}</text>
    </g>
  `;
}

function renderCard({ x, y, w, h, title, lines = [], badge = null, t, borderColor, accentColor }) {
  const stroke = borderColor || t.cardBorder;
  const accent = accentColor || stroke;
  let body = `
    <g>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${t.cardBg}" stroke="${stroke}" stroke-width="1.2"/>
      <rect x="${x}" y="${y}" width="4" height="${h}" rx="2" fill="${accent}"/>
      <text x="${x + 12}" y="${y + 20}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="11.5" font-weight="700" fill="${t.cardTitle}">${esc(title)}</text>
  `;
  let curY = y + 36;
  for (const line of lines) {
    const isMono = typeof line === 'object' && line.mono;
    const txt = typeof line === 'object' ? line.text : line;
    const fill = (typeof line === 'object' && line.color) ? line.color : t.cardSub;
    body += `<text x="${x + 12}" y="${curY}" font-family="${isMono ? "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" : "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"}" font-size="${isMono ? 9.5 : 10}" fill="${fill}">${esc(txt)}</text>`;
    curY += 15;
  }
  if (badge) {
    body += renderBadge(x + 12, y + h - 25, badge.text, badge.bg, badge.border, badge.color, 9);
  }
  body += '</g>';
  return body;
}

function renderConnectorLabel(x, y, text, t) {
  const w = Math.max(40, Math.round(text.length * 5.6 + 12));
  return `
    <g>
      <rect x="${x - w / 2}" y="${y - 8}" width="${w}" height="16" rx="3" fill="${t.arrowLabelBg}" stroke="${t.railBorder}" stroke-width="0.75"/>
      <text x="${x}" y="${y + 3}" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="8.8" font-weight="600" fill="${t.arrowLabelText}">${esc(text)}</text>
    </g>
  `;
}

function buildTargetSpec(cfg) {
  const target = cfg.infra.deploymentTarget;
  const runnerMeta = RUNNERS[cfg.runner];
  const imgInfo = resolveImageReference(cfg);
  const tier = SIZING_TIERS[cfg.infra.tier] || SIZING_TIERS.production;

  const toolNames = cfg.components.map((id) => COMPONENTS[id]?.name || id);
  const toolSummary = toolNames.length === 0
    ? 'Minimal Base (Git + curl + jq)'
    : toolNames.length <= 4
      ? toolNames.join(', ')
      : `${toolNames.slice(0, 3).join(', ')} +${toolNames.length - 3} more`;

  const ciLabelMap = {
    'github-runner': {
      platform: 'GitHub Actions Control Plane',
      endpoint: 'api.github.com · HTTPS 443',
      protocol: 'Outbound Long-Poll / ARC Webhook'
    },
    'gitlab-runner': {
      platform: 'GitLab CI/CD Control Plane',
      endpoint: 'gitlab.com / Self-Managed · HTTPS 443',
      protocol: 'glrt-* Auth Token · Outbound Poll'
    },
    'azure-devops-agent': {
      platform: 'Azure DevOps Pipelines',
      endpoint: 'dev.azure.com · HTTPS 443',
      protocol: 'Agent Pool Queue · Outbound Poll'
    }
  };
  const ci = ciLabelMap[cfg.runner];

  if (target === 'aws') {
    const cost = estimateMonthlyCost(cfg);
    return {
      envTitle: `AWS CLOUD PERIMETER · ${cfg.infra.region.toUpperCase()}`,
      netTitle: cfg.infra.privateNetwork
        ? 'VPC 10.0.0.0/16 · PRIVATE SUBNET'
        : 'VPC 10.0.0.0/16 · RUNNER SUBNET',
      securityPill: cfg.infra.privateNetwork ? 'SSH DISABLED · DENY INBOUND' : 'SG RESTRICTED INBOUND',
      edgeTitle: cfg.infra.privateNetwork ? 'PUBLIC SUBNET EGRESS EDGE' : 'INTERNET GATEWAY EDGE',
      edgeDetail: cfg.infra.privateNetwork
        ? 'NAT Gateway + IGW · Outbound HTTPS 443 only · VPC Flow Logs'
        : 'Direct IGW Egress · Outbound HTTPS 443',
      layer1LeftTitle: 'AWS Auto Scaling Group (ASG)',
      layer1LeftLines: [
        `Launch Template: ${cost.instanceType} (${cost.archLabel})`,
        `Tier: ${tier.name} · ${cfg.infra.useSpot ? 'Mixed Spot (60-90% savings)' : 'On-Demand'}`
      ],
      layer1RightTitle: 'Scaling & Spot Lifecycle',
      layer1RightLines: [
        cfg.infra.scaleToZero ? 'Scale-to-Zero: min=0 · Target CPU 70%' : `Min Warm Pool · Target CPU 70%`,
        cfg.infra.useSpot ? 'EC2 IMDSv2 2-min Spot Eviction Hook' : 'Graceful Scale-In Drain Hook'
      ],
      sandboxTitle: 'Docker Engine (DinD)',
      sandboxLines: [
        'Host Ubuntu 24.04 + Docker',
        cfg.ephemeral ? 'Single-job clean container' : 'Isolated job containers',
        'SIGTERM graceful unregister'
      ],
      operatorLines: [
        'AWS SSM Session Manager',
        'No SSH keys · No port 22',
        'IAM-audited shell sessions'
      ],
      iacLines: [
        'Stack Builder / Terraform',
        `aws/${cfg.runner}/`,
        'terraform plan → apply'
      ],
      identityLines: [
        'IAM Instance Profile',
        'Least-privilege SSM + CW',
        'AWS Secrets Mgr / TF_VAR'
      ],
      obsActive: cfg.infra.centralizedLogging || cfg.infra.runnerMonitoring,
      obsLines: [
        cfg.infra.centralizedLogging ? 'CloudWatch Logs (30d)' : 'CloudWatch Logs: Off',
        cfg.infra.privateNetwork ? 'VPC Flow Logs: Enabled' : 'VPC Flow Logs: Optional',
        cfg.infra.runnerMonitoring ? 'Prometheus Metrics: On' : 'CPU / ASG Metrics: On'
      ],
      cacheActive: cfg.infra.distributedCache,
      cacheLines: [
        cfg.infra.distributedCache ? 'Amazon S3 Build Cache' : 'S3 Build Cache: Optional',
        'Shared across ephemeral',
        'KMS-encrypted objects'
      ],
      basePillars: [
        { title: 'EC2 Multi-AZ Compute', sub: `${cost.instanceType} · ${cfg.infra.useSpot ? 'Spot Diversified' : 'On-Demand'}` },
        { title: 'Encrypted EBS gp3', sub: '64 GB+ · AWS KMS · Ephemeral' },
        { title: 'IMDSv2 & Isolation', sub: 'Token Required · VPC Flow Logs' }
      ],
      costBadge: `~$${cost.low}-${cost.high}/mo`,
      ci,
      runnerMeta,
      imgInfo,
      toolSummary
    };
  }

  if (target === 'azure') {
    const cost = estimateMonthlyCost(cfg);
    return {
      envTitle: `AZURE CLOUD PERIMETER · ${cfg.infra.region.toUpperCase()}`,
      netTitle: cfg.infra.privateNetwork
        ? 'VNET 10.0.0.0/16 · PRIVATE SUBNET'
        : 'VNET 10.0.0.0/16 · RUNNER SUBNET',
      securityPill: cfg.infra.privateNetwork ? 'SSH DISABLED · NSG DENY INBOUND' : 'NSG RESTRICTED',
      edgeTitle: 'VNET EGRESS & NSG PERIMETER',
      edgeDetail: 'NSG Outbound HTTPS 443 · NAT / Service Endpoints · Zero Inbound',
      layer1LeftTitle: 'Azure VM Scale Set (VMSS)',
      layer1LeftLines: [
        `SKU: ${cost.instanceType} · Flexible Orch.`,
        `Zones 1, 2, 3 · ${cfg.infra.useSpot ? 'Spot Priority' : 'Regular'}`
      ],
      layer1RightTitle: 'Autoscale & Spot Events',
      layer1RightLines: [
        cfg.infra.scaleToZero ? 'Scale-to-Zero: min=0 · CPU 70%/30%' : 'Warm Pool · CPU 70% / 30%',
        cfg.infra.useSpot ? 'IMDS Scheduled Events Eviction' : 'Graceful Scale-In Drain'
      ],
      sandboxTitle: 'Docker Engine (DinD)',
      sandboxLines: [
        'Host Ubuntu 24.04 + Docker',
        cfg.ephemeral ? 'Single-job clean container' : 'Isolated job containers',
        'SIGTERM graceful unregister'
      ],
      operatorLines: [
        'Azure Bastion / Serial',
        'No SSH port 22 exposed',
        'RBAC-audited access'
      ],
      iacLines: [
        'Stack Builder / Terraform',
        `azure/${cfg.runner}/`,
        'terraform plan → apply'
      ],
      identityLines: [
        'System Managed Identity',
        'Minimal Azure RBAC',
        'Key Vault / TF_VAR'
      ],
      obsActive: cfg.infra.centralizedLogging || cfg.infra.runnerMonitoring,
      obsLines: [
        cfg.infra.centralizedLogging ? 'Azure Log Analytics (30d)' : 'Log Analytics: Off',
        'Azure Monitor Metrics',
        cfg.infra.runnerMonitoring ? 'Prometheus Metrics: On' : 'Autoscale Rule Alerts'
      ],
      cacheActive: cfg.infra.distributedCache,
      cacheLines: [
        cfg.infra.distributedCache ? 'Azure Blob Build Cache' : 'Blob Cache: Optional',
        'Shared across VMSS nodes',
        'Managed-key encryption'
      ],
      basePillars: [
        { title: 'VMSS Zones 1-3 Compute', sub: `${cost.instanceType} · ${cfg.infra.useSpot ? 'Spot Flexible' : 'Standard'}` },
        { title: 'Encrypted StandardSSD', sub: '64 GB+ · Platform-Managed Keys' },
        { title: 'IMDS & Cloud-Init', sub: 'Scheduled Events · Immutable OS' }
      ],
      costBadge: `~$${cost.low}-${cost.high}/mo`,
      ci,
      runnerMeta,
      imgInfo,
      toolSummary
    };
  }

  if (target === 'kubernetes') {
    const k8s = cfg.infra.k8s;
    const modeMeta = K8S_CONTAINER_MODES[k8s.containerMode] || K8S_CONTAINER_MODES.kubernetes;
    const orchMap = {
      'github-runner': 'Actions Runner Controller (ARC)',
      'gitlab-runner': 'GitLab Runner Helm Operator',
      'azure-devops-agent': 'KEDA ScaledJob Controller'
    };
    return {
      envTitle: `KUBERNETES CLUSTER · NS: ${k8s.namespace}`,
      netTitle: `NAMESPACE: ${k8s.namespace} · NETWORKPOLICY`,
      securityPill: k8s.containerMode === 'dind' ? 'ISOLATED CI NODES (DIND)' : 'ROOTLESS · NO PRIVILEGED PODS',
      edgeTitle: 'CLUSTER EGRESS & API BOUNDARY',
      edgeDetail: 'NetworkPolicy Egress HTTPS 443 · No Ingress Required · Pod Security',
      layer1LeftTitle: orchMap[cfg.runner],
      layer1LeftLines: [
        `Namespace: ${k8s.namespace} · Max: ${k8s.maxReplicas} pods`,
        `Helm / CRD declarative lifecycle`
      ],
      layer1RightTitle: 'Event-Driven Scale-to-Zero',
      layer1RightLines: [
        cfg.infra.scaleToZero ? `min=0 → max=${k8s.maxReplicas} pods on job event` : `Warm min=1 → max=${k8s.maxReplicas} pods`,
        'Instant pod teardown post-job'
      ],
      sandboxTitle: `Mode: ${modeMeta.id}`,
      sandboxLines: [
        k8s.containerMode === 'kubernetes' ? 'Sibling job pods (rootless)' : k8s.containerMode === 'dind' ? 'Privileged DinD sidecar' : 'Direct container exec',
        cfg.nonRoot ? 'runAsNonRoot: true' : 'Custom UID policy',
        'Ephemeral pod filesystem'
      ],
      operatorLines: [
        'kubectl logs / exec',
        'RBAC-scoped to namespace',
        'No node SSH required'
      ],
      iacLines: [
        'Stack Builder / Helm',
        `kubernetes/${cfg.runner}/`,
        'helm upgrade --install'
      ],
      identityLines: [
        'K8s ServiceAccount / OIDC',
        'K8s Secret / External Secrets',
        'Zero tokens in Git'
      ],
      obsActive: cfg.infra.centralizedLogging || cfg.infra.runnerMonitoring,
      obsLines: [
        'Cluster Log Collector',
        cfg.infra.runnerMonitoring ? 'Prometheus ServiceMonitor' : 'Pod / Controller Events',
        'Grafana / Alerting ready'
      ],
      cacheActive: cfg.infra.distributedCache,
      cacheLines: [
        cfg.infra.distributedCache ? 'S3 / Blob / RWX PVC Cache' : 'PVC / Object Cache: Opt.',
        'Shared across job pods',
        'Ephemeral pod scratch vol.'
      ],
      basePillars: [
        { title: 'K8s Worker Node Pool', sub: `${cfg.platforms.join(' / ')} · Tainted CI Nodes` },
        { title: 'Container Runtime & CSI', sub: 'containerd · Ephemeral Storage' },
        { title: 'Cluster Control Plane', sub: 'API Server · RBAC · Pod Security' }
      ],
      costBadge: `${cfg.infra.scaleToZero ? '0' : '1'}→${k8s.maxReplicas} pods`,
      ci,
      runnerMeta,
      imgInfo,
      toolSummary
    };
  }

  // Docker Compose / Single Host
  return {
    envTitle: 'DOCKER HOST PERIMETER · SINGLE HOST / ON-PREM',
    netTitle: 'HOST BRIDGE NETWORK · CONTAINER ISOLATION',
    securityPill: cfg.nonRoot ? 'NON-ROOT CONTAINER · NO INBOUND' : 'CONTAINER ISOLATION',
    edgeTitle: 'HOST EGRESS INTERFACE',
    edgeDetail: 'Outbound HTTPS 443 via Host NAT · Zero Inbound Ports Exposed',
    layer1LeftTitle: 'Docker Compose Orchestrator',
    layer1LeftLines: [
      `docker-compose.yml · restart policy`,
      `Sibling host & spot scripts ready`
    ],
    layer1RightTitle: 'Container Lifecycle',
    layer1RightLines: [
      cfg.ephemeral ? 'Ephemeral single-job mode' : 'Persistent runner worker',
      'SIGTERM trap -> clean unregister'
    ],
    sandboxTitle: 'Docker Engine Runtime',
    sandboxLines: [
      'Docker Socket / BuildKit',
      cfg.nonRoot ? 'Non-root runner user' : 'Custom runtime user',
      'Local cache volumes'
    ],
    operatorLines: [
      'docker compose logs / ps',
      'Local or VPN host admin',
      'No public runner ports'
    ],
    iacLines: [
      'Stack Builder / Compose',
      'docker-compose.yml',
      'docker compose up -d'
    ],
    identityLines: [
      '.env / Host Secret Store',
      'Runtime env injection',
      'Never committed to Git'
    ],
    obsActive: true,
    obsLines: [
      'Docker json-file / journald',
      'Container healthcheck',
      'Optional Prom / Grafana'
    ],
    cacheActive: false,
    cacheLines: [
      'Local Docker Volumes',
      'BuildKit layer cache',
      'Host workspace mount'
    ],
    basePillars: [
      { title: 'Linux Host OS', sub: `Ubuntu / Debian · ${cfg.platforms.join(', ')}` },
      { title: 'Docker Engine & BuildKit', sub: 'OCI Runtime · Local Volumes' },
      { title: 'Host Firewall & Security', sub: 'Outbound-Only · Least Privilege' }
    ],
    costBadge: 'Self-Hosted',
    ci,
    runnerMeta,
    imgInfo,
    toolSummary
  };
}

/**
 * Generate a live, reactive Oracle product documentation-style SVG diagram
 * for the user's current Stack Builder configuration.
 */
export function generateArchitectureSvg(inputConfig, options = {}) {
  const cfg = normalizeConfig(inputConfig);
  const themeKey = options.theme === 'dark' ? 'dark' : 'light';
  const t = THEMES[themeKey];
  const spec = buildTargetSpec(cfg);
  const targetMeta = DEPLOYMENT_TARGETS[cfg.infra.deploymentTarget];
  const baseLabel = BASE_IMAGES[cfg.baseImage]?.id || cfg.baseImage;

  const title = `Self-Hosted DevOps Environment Architecture — ${spec.runnerMeta.shortName} on ${targetMeta.name}`;
  const subtitle = `Image: ${truncate(spec.imgInfo.ref, 56)}  ·  Arch: ${cfg.platforms.join(', ')}  ·  ${cfg.nonRoot ? 'Non-Root' : 'Root'} / ${cfg.ephemeral ? 'Ephemeral' : 'Persistent'}`;

  return renderDiagramSvg({
    t,
    title,
    subtitle,
    headerBadges: [spec.runnerMeta.badge, targetMeta.badge, spec.costBadge],
    ciBox: {
      title: spec.ci.platform,
      line1: spec.ci.endpoint,
      line2: spec.ci.protocol
    },
    regBox: {
      title: 'Container Registry & Supply Chain',
      line1: truncate(spec.imgInfo.ref, 42),
      line2: 'Trivy CVE Scan · Syft SBOM · Cosign'
    },
    devLines: ['Git Push / Pull Request', 'Workflow / Pipeline Trigger', 'Status & Log Feedback'],
    iacLines: spec.iacLines,
    operatorLines: spec.operatorLines,
    auditLines: [
      `Non-root: ${cfg.nonRoot ? 'Enforced' : 'Disabled'}`,
      `Ephemeral: ${cfg.ephemeral ? 'Single-job' : 'Persistent'}`,
      `Pin Versions: ${cfg.pinVersions ? 'Pinned ARGs' : 'Rolling'}`
    ],
    envTitle: spec.envTitle,
    netTitle: spec.netTitle,
    securityPill: spec.securityPill,
    edgeTitle: spec.edgeTitle,
    edgeDetail: spec.edgeDetail,
    layer1LeftTitle: spec.layer1LeftTitle,
    layer1LeftLines: spec.layer1LeftLines,
    layer1RightTitle: spec.layer1RightTitle,
    layer1RightLines: spec.layer1RightLines,
    runnerTitle: `${spec.runnerMeta.name} Fleet`,
    runnerLines: [
      `Base: ${baseLabel} · ${cfg.platforms.join(', ')}`,
      `Tools: ${truncate(spec.toolSummary, 40)}`,
      `Security: ${cfg.nonRoot ? 'USER runner (non-root)' : 'root'} · ${cfg.ephemeral ? 'ephemeral' : 'persistent'}`
    ],
    sandboxTitle: spec.sandboxTitle,
    sandboxLines: spec.sandboxLines,
    basePillars: spec.basePillars,
    identityLines: spec.identityLines,
    obsActive: spec.obsActive,
    obsLines: spec.obsLines,
    cacheActive: spec.cacheActive,
    cacheLines: spec.cacheLines
  });
}

/**
 * Generate the canonical multi-cloud / multi-target reference architecture SVG
 * used in ARCHITECTURE.md and documentation.
 */
export function generateReferenceArchitectureSvg(options = {}) {
  const themeKey = options.theme === 'dark' ? 'dark' : 'light';
  const t = THEMES[themeKey];

  return renderDiagramSvg({
    t,
    title: 'Self-Hosted DevOps — Environment Reference Architecture',
    subtitle: 'Multi-Cloud & Kubernetes CI/CD Runner Platform  ·  Zero Inbound Exposure  ·  Scale-to-Zero  ·  Ephemeral Execution',
    headerBadges: ['GH / GL / AZDO', 'AWS · AZURE · K8S · DOCKER', 'ZERO-TRUST'],
    ciBox: {
      title: 'CI/CD Control Planes (SaaS / Self-Managed)',
      line1: 'GitHub Actions · GitLab CI · Azure DevOps',
      line2: 'Outbound-Only HTTPS 443 Polling & Job Dispatch'
    },
    regBox: {
      title: 'Sibling Image Registries & Supply Chain',
      line1: 'ghcr.io/fok666/* · Docker Hub · Vendor / Custom',
      line2: 'Multi-Arch (amd64/arm64) · Trivy · Syft · Cosign'
    },
    devLines: ['Git Push / Pull Request', 'Pipeline & Workflow Events', 'Live Job Logs & Status'],
    iacLines: ['Interactive Stack Builder', 'Terraform (AWS / Azure)', 'Helm / KEDA / Compose'],
    operatorLines: ['AWS SSM Session Manager', 'Azure Bastion / kubectl', 'Zero SSH · No Port 22'],
    auditLines: ['Zero Hardcoded Secrets', 'Plan Before Mutate', 'Non-Root & Ephemeral'],
    envTitle: 'DEPLOYMENT ENVIRONMENT (AWS / AZURE / K8S / DOCKER)',
    netTitle: 'NETWORK PERIMETER (PRIVATE VPC / VNET / K8S NS)',
    securityPill: 'SSH DISABLED · DENY INBOUND',
    edgeTitle: 'CONTROLLED EGRESS EDGE',
    edgeDetail: 'NAT Gateway (AWS) · NSG Outbound (Azure) · K8s NetworkPolicy · HTTPS 443 Only',
    layer1LeftTitle: 'Autoscaling & Orchestration',
    layer1LeftLines: [
      'AWS ASG · Azure VMSS Flexible',
      'K8s ARC / GitLab Helm / KEDA · Compose'
    ],
    layer1RightTitle: 'Dynamic Scale-to-Zero & Spot',
    layer1RightLines: [
      'Scale 0→N (CPU 70% or Job Queue Events)',
      'Spot Eviction Monitor + Graceful Drain'
    ],
    runnerTitle: 'Hardened Runner Fleet (Multi-Profile Images)',
    runnerLines: [
      'Profiles: minimal · k8s · iac · iac-pwsh · full',
      'OS: Ubuntu 24.04/26.04 · Debian · amd64/arm64',
      'Security: non-root runner · ephemeral single-job'
    ],
    sandboxTitle: 'Job Execution Sandbox',
    sandboxLines: [
      'K8s Pod Mode (rootless)',
      'Docker / DinD (isolated)',
      'SIGTERM clean unregister'
    ],
    basePillars: [
      { title: 'Cloud & Node Compute', sub: 'AWS Multi-AZ EC2 · Azure Zones 1-3 · K8s Nodes' },
      { title: 'Encrypted Storage', sub: 'EBS gp3 (KMS) · StandardSSD · CSI Ephemeral' },
      { title: 'Metadata & Hardening', sub: 'IMDSv2 / Azure IMDS · Pod Security · Immutable' }
    ],
    identityLines: [
      'IAM Role / Managed Identity',
      'K8s Secrets / ESO / OIDC',
      'Zero Hardcoded Tokens'
    ],
    obsActive: true,
    obsLines: [
      'CloudWatch / Log Analytics',
      'VPC Flow Logs & Audit',
      'Prometheus / Grafana'
    ],
    cacheActive: true,
    cacheLines: [
      'S3 / Azure Blob / RWX PVC',
      'Shared Ephemeral Cache',
      'Encrypted Build Artifacts'
    ]
  });
}

function renderDiagramSvg(d) {
  const { t } = d;
  const uid = 'arch';

  // Header right-aligned badges
  let badgeX = 1098;
  const headerBadgesSvg = [...d.headerBadges].reverse().map((text) => {
    const w = Math.max(54, Math.round(text.length * 6.4 + 18));
    badgeX -= w + 8;
    return `
      <g>
        <rect x="${badgeX}" y="15" width="${w}" height="22" rx="4" fill="${t.headerPillBg}" stroke="${t.headerPillBorder}" stroke-width="1"/>
        <text x="${badgeX + w / 2}" y="29.5" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="9.5" font-weight="700" fill="${t.headerPillText}">${esc(text)}</text>
      </g>
    `;
  }).join('');

  // Infrastructure Base 3 pillars
  const pillarW = 194;
  const pillarGap = 11;
  const pillarStartX = 256;
  const basePillarsSvg = d.basePillars.map((p, idx) => {
    const px = pillarStartX + idx * (pillarW + pillarGap);
    return `
      <g>
        <rect x="${px}" y="622" width="${pillarW}" height="38" rx="4" fill="${t.basePillarBg}" stroke="${t.basePillarBorder}" stroke-width="1"/>
        <text x="${px + 10}" y="637" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="10.5" font-weight="700" fill="${t.baseTitle}">${esc(p.title)}</text>
        <text x="${px + 10}" y="652" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="8.6" fill="${t.baseSub}">${esc(truncate(p.sub, 32))}</text>
      </g>
    `;
  }).join('');

  const secPillW = Math.max(130, Math.round(d.securityPill.length * 6.1 + 18));
  const secPillX = 856 - secPillW;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1120 742" width="1120" height="742" role="img" aria-label="${esc(d.title)}">
  <title>${esc(d.title)}</title>
  <desc>${esc(d.subtitle)}</desc>
  <defs>
    <marker id="${uid}-arrow-main" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="${t.arrowMain}"/>
    </marker>
    <marker id="${uid}-arrow-ctrl" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="${t.arrowCtrl}"/>
    </marker>
    <marker id="${uid}-arrow-sec" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="${t.arrowSec}"/>
    </marker>
  </defs>

  <!-- Outer Technical Blueprint Canvas -->
  <rect x="0.5" y="0.5" width="1119" height="741" rx="8" fill="${t.bg}" stroke="${t.outerBorder}" stroke-width="1"/>

  <!-- Top Header Banner -->
  <path d="M 8 0.5 H 1112 A 7.5 7.5 0 0 1 1119.5 8 V 52 H 0.5 V 8 A 7.5 7.5 0 0 1 8 0.5 Z" fill="${t.headerBg}"/>
  <text x="20" y="24" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="14" font-weight="700" fill="${t.headerText}">${esc(d.title)}</text>
  <text x="20" y="42" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="10" fill="${t.headerSub}">${esc(d.subtitle)}</text>
  ${headerBadgesSvg}

  <!-- ====================================================================== -->
  <!-- LEFT RAIL: USER TOUCH POINTS & INTERFACES                              -->
  <!-- ====================================================================== -->
  <rect x="16" y="66" width="192" height="618" rx="6" fill="${t.railBg}" stroke="${t.railBorder}" stroke-width="1" stroke-dasharray="4 3"/>
  <text x="26" y="83" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.5" font-weight="700" letter-spacing="0.06em" fill="${t.railLabel}">USER TOUCH POINTS</text>

  ${renderCard({
    x: 26, y: 94, w: 172, h: 112,
    title: 'Developers',
    lines: d.devLines,
    badge: { text: 'GIT / HTTPS 443', bg: t.pillBg, border: t.railBorder, color: t.pillText },
    t, accentColor: t.arrowMain
  })}

  ${renderCard({
    x: 26, y: 224, w: 172, h: 122,
    title: 'Platform Engineers',
    lines: d.iacLines,
    badge: { text: 'IAC / GITOPS', bg: t.pillBg, border: t.railBorder, color: t.pillText },
    t, accentColor: t.envBorder
  })}

  ${renderCard({
    x: 26, y: 364, w: 172, h: 128,
    title: 'Operator Interface',
    lines: d.operatorLines,
    badge: { text: 'NO SSH · AUDITED', bg: t.secBg, border: t.secBorder, color: t.secText },
    t, accentColor: t.secBorder
  })}

  ${renderCard({
    x: 26, y: 510, w: 172, h: 158,
    title: 'Governance & Policy',
    lines: [
      ...d.auditLines,
      { text: 'stack-spec.json contract', mono: true, color: t.cardMuted }
    ],
    badge: { text: 'LEAST PRIVILEGE', bg: t.okBg, border: t.okBorder, color: t.okText },
    t, accentColor: t.okBorder
  })}

  <!-- ====================================================================== -->
  <!-- TOP EXTERNAL INTERFACES: CI/CD CONTROL PLANE & REGISTRIES              -->
  <!-- ====================================================================== -->
  <g>
    <rect x="228" y="64" width="316" height="68" rx="6" fill="${t.extBg}" stroke="${t.extBorder}" stroke-width="1.5"/>
    <rect x="228" y="64" width="316" height="4" rx="2" fill="${t.extAccent}"/>
    <text x="242" y="85" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="11.5" font-weight="700" fill="${t.cardTitle}">${esc(d.ciBox.title)}</text>
    <text x="242" y="102" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="9.5" fill="${t.cardSub}">${esc(d.ciBox.line1)}</text>
    <text x="242" y="119" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.8" fill="${t.cardMuted}">${esc(d.ciBox.line2)}</text>
  </g>

  <g>
    <rect x="564" y="64" width="316" height="68" rx="6" fill="${t.extBg}" stroke="${t.extBorder}" stroke-width="1.5"/>
    <rect x="564" y="64" width="316" height="4" rx="2" fill="${t.extAccent}"/>
    <text x="578" y="85" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="11.5" font-weight="700" fill="${t.cardTitle}">${esc(d.regBox.title)}</text>
    <text x="578" y="102" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="9.5" fill="${t.cardSub}">${esc(d.regBox.line1)}</text>
    <text x="578" y="119" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.8" fill="${t.cardMuted}">${esc(d.regBox.line2)}</text>
  </g>

  <!-- ====================================================================== -->
  <!-- CENTER: ENVIRONMENT PERIMETER -> NETWORK PERIMETER -> LAYERS -> BASE   -->
  <!-- ====================================================================== -->
  <!-- Outer Environment Perimeter -->
  <rect x="228" y="178" width="652" height="506" rx="7" fill="${t.envBg}" stroke="${t.envBorder}" stroke-width="1.8" stroke-dasharray="7 4"/>

  <!-- Network & Isolation Perimeter -->
  <rect x="244" y="206" width="620" height="378" rx="6" fill="${t.netBg}" stroke="${t.netBorder}" stroke-width="1.5"/>

  <!-- Vertical external connectors drawn behind perimeter tabs for clean crossing -->
  <line x1="386" y1="135" x2="386" y2="223" stroke="${t.arrowMain}" stroke-width="1.8" marker-start="url(#${uid}-arrow-main)" marker-end="url(#${uid}-arrow-main)"/>
  ${renderConnectorLabel(386, 151, 'HTTPS 443 (OUTBOUND)', t)}
  <line x1="722" y1="133" x2="722" y2="223" stroke="${t.arrowMain}" stroke-width="1.8" marker-end="url(#${uid}-arrow-main)"/>
  ${renderConnectorLabel(722, 151, 'OCI PULL (TLS)', t)}

  <!-- Perimeter Tab Headers & Security Pill (above connector lines) -->
  ${renderTabHeader(238, 168, d.envTitle, t.envTabBg, t.envTabText)}
  ${renderTabHeader(254, 196, d.netTitle, t.netTabBg, t.netTabText)}
  ${renderBadge(secPillX, 197, d.securityPill, t.secBg, t.secBorder, t.secText, 9)}

  <!-- Controlled Egress Edge Strip -->
  <rect x="258" y="226" width="592" height="42" rx="5" fill="${t.edgeBg}" stroke="${t.edgeBorder}" stroke-width="1.2"/>
  <text x="270" y="243" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="10.2" font-weight="700" letter-spacing="0.03em" fill="${t.edgeTitle}">${esc(d.edgeTitle)}</text>
  <text x="270" y="259" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="9.1" fill="${t.edgeSub}">${esc(d.edgeDetail)}</text>

  <!-- LAYER 1: Orchestration & Autoscaling Layer -->
  <rect x="258" y="280" width="592" height="106" rx="5" fill="${t.layer1Bg}" stroke="${t.layer1Border}" stroke-width="1.3"/>
  ${renderTabHeader(268, 271, 'LAYER 1 · ORCHESTRATION & AUTOSCALING', t.layer1TagBg, t.layer1TagText)}

  <rect x="270" y="299" width="278" height="75" rx="5" fill="${t.subBoxBg}" stroke="${t.subBoxBorder}" stroke-width="1"/>
  <text x="282" y="319" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="11.2" font-weight="700" fill="${t.cardTitle}">${esc(d.layer1LeftTitle)}</text>
  <text x="282" y="338" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.8" fill="${t.cardSub}">${esc(d.layer1LeftLines[0] || '')}</text>
  <text x="282" y="356" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.8" fill="${t.cardMuted}">${esc(d.layer1LeftLines[1] || '')}</text>

  <rect x="560" y="299" width="278" height="75" rx="5" fill="${t.subBoxBg}" stroke="${t.subBoxBorder}" stroke-width="1"/>
  <text x="572" y="319" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="11.2" font-weight="700" fill="${t.cardTitle}">${esc(d.layer1RightTitle)}</text>
  <text x="572" y="338" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.8" fill="${t.cardSub}">${esc(d.layer1RightLines[0] || '')}</text>
  <text x="572" y="356" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.8" fill="${t.cardMuted}">${esc(d.layer1RightLines[1] || '')}</text>

  <!-- LAYER 2: Runner Execution & Runtime Layer -->
  <rect x="258" y="406" width="592" height="164" rx="5" fill="${t.layer2Bg}" stroke="${t.layer2Border}" stroke-width="1.3"/>
  ${renderTabHeader(268, 397, 'LAYER 2 · RUNNER EXECUTION & RUNTIME', t.layer2TagBg, t.layer2TagText)}

  <rect x="270" y="425" width="352" height="132" rx="5" fill="${t.subBoxBg}" stroke="${t.subBoxBorder}" stroke-width="1"/>
  <text x="282" y="446" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="11.5" font-weight="700" fill="${t.cardTitle}">${esc(d.runnerTitle)}</text>
  <text x="282" y="468" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="9.4" fill="${t.cardSub}">${esc(d.runnerLines[0] || '')}</text>
  <text x="282" y="489" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.8" fill="${t.cardSub}">${esc(d.runnerLines[1] || '')}</text>
  <text x="282" y="510" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="9.3" fill="${t.cardMuted}">${esc(d.runnerLines[2] || '')}</text>
  ${renderBadge(282, 526, 'OUTBOUND REGISTER', t.okBg, t.okBorder, t.okText, 8.8)}
  ${renderBadge(410, 526, 'ZERO INBOUND', t.secBg, t.secBorder, t.secText, 8.8)}

  <rect x="634" y="425" width="204" height="132" rx="5" fill="${t.subBoxBg}" stroke="${t.subBoxBorder}" stroke-width="1"/>
  <text x="646" y="446" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="11.2" font-weight="700" fill="${t.cardTitle}">${esc(d.sandboxTitle)}</text>
  <text x="646" y="468" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.7" fill="${t.cardSub}">${esc(d.sandboxLines[0] || '')}</text>
  <text x="646" y="488" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.7" fill="${t.cardSub}">${esc(d.sandboxLines[1] || '')}</text>
  <text x="646" y="508" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.7" fill="${t.cardMuted}">${esc(d.sandboxLines[2] || '')}</text>
  ${renderBadge(646, 526, 'JOB WORKSPACE', t.pillBg, t.railBorder, t.pillText, 8.8)}

  <!-- SOLID INFRASTRUCTURE BASE / FOUNDATION PLINTH -->
  <rect x="244" y="596" width="620" height="74" rx="6" fill="${t.baseBg}" stroke="${t.baseBorder}" stroke-width="1.5"/>
  <rect x="256" y="601" width="228" height="16" rx="3" fill="${t.baseTagBg}"/>
  <text x="264" y="612" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="8.8" font-weight="700" letter-spacing="0.05em" fill="${t.baseTagText}">BASE · INFRASTRUCTURE FOUNDATION</text>
  ${basePillarsSvg}

  <!-- ====================================================================== -->
  <!-- RIGHT RAIL: ADJACENT COMPONENTS & SUPPORTING SERVICES                  -->
  <!-- ====================================================================== -->
  <rect x="902" y="66" width="202" height="618" rx="6" fill="${t.railBg}" stroke="${t.railBorder}" stroke-width="1" stroke-dasharray="4 3"/>
  <text x="912" y="83" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.5" font-weight="700" letter-spacing="0.06em" fill="${t.railLabel}">ADJACENT COMPONENTS</text>

  ${renderCard({
    x: 912, y: 172, w: 182, h: 144,
    title: 'Identity & Secrets',
    lines: d.identityLines,
    badge: { text: 'ZERO HARDCODED SECRETS', bg: t.okBg, border: t.okBorder, color: t.okText },
    t, accentColor: t.okBorder
  })}

  ${renderCard({
    x: 912, y: 340, w: 182, h: 148,
    title: 'Observability & Logs',
    lines: d.obsLines,
    badge: d.obsActive
      ? { text: 'TELEMETRY ACTIVE', bg: t.okBg, border: t.okBorder, color: t.okText }
      : { text: 'BASIC METRICS', bg: t.mutedBg, border: t.mutedBorder, color: t.mutedText },
    t, accentColor: d.obsActive ? t.layer1Border : t.mutedBorder
  })}

  ${renderCard({
    x: 912, y: 512, w: 182, h: 156,
    title: 'Build Cache & Artifacts',
    lines: d.cacheLines,
    badge: d.cacheActive
      ? { text: 'SHARED CACHE ON', bg: t.okBg, border: t.okBorder, color: t.okText }
      : { text: 'OPTIONAL ADD-ON', bg: t.warnBg, border: t.warnBorder, color: t.warnText },
    t, accentColor: d.cacheActive ? t.okBorder : t.warnBorder
  })}

  <!-- ====================================================================== -->
  <!-- ORTHOGONAL INTERFACE CONNECTORS                                        -->
  <!-- ====================================================================== -->
  <!-- Developers -> CI/CD Control Plane -->
  <line x1="198" y1="112" x2="225" y2="112" stroke="${t.arrowMain}" stroke-width="1.6" marker-end="url(#${uid}-arrow-main)"/>

  <!-- Platform Engineers -> Environment Perimeter (IaC) -->
  <line x1="198" y1="285" x2="225" y2="285" stroke="${t.arrowCtrl}" stroke-width="1.5" stroke-dasharray="4 3" marker-end="url(#${uid}-arrow-ctrl)"/>

  <!-- Operator Interface -> Runner Execution Layer (Audited, No SSH) -->
  <path d="M 198 446 H 255" fill="none" stroke="${t.arrowSec}" stroke-width="1.4" stroke-dasharray="3 3" marker-end="url(#${uid}-arrow-sec)"/>

  <!-- Internal vertical layer flows -->
  <line x1="554" y1="268" x2="554" y2="278" stroke="${t.arrowMain}" stroke-width="1.5" marker-end="url(#${uid}-arrow-main)"/>
  <line x1="554" y1="386" x2="554" y2="403" stroke="${t.arrowMain}" stroke-width="1.5" marker-end="url(#${uid}-arrow-main)"/>
  <line x1="554" y1="570" x2="554" y2="593" stroke="${t.arrowCtrl}" stroke-width="1.5" stroke-dasharray="3 2" marker-end="url(#${uid}-arrow-ctrl)"/>

  <!-- Runner Fleet <-> Job Sandbox -->
  <line x1="622" y1="490" x2="632" y2="490" stroke="${t.arrowMain}" stroke-width="1.5" marker-end="url(#${uid}-arrow-main)"/>

  <!-- Environment Perimeter <-> Adjacent Components (Right Rail) -->
  <line x1="880" y1="244" x2="909" y2="244" stroke="${t.arrowCtrl}" stroke-width="1.5" stroke-dasharray="4 3" marker-start="url(#${uid}-arrow-ctrl)" marker-end="url(#${uid}-arrow-ctrl)"/>
  <line x1="880" y1="414" x2="909" y2="414" stroke="${t.arrowCtrl}" stroke-width="1.5" stroke-dasharray="4 3" marker-end="url(#${uid}-arrow-ctrl)"/>
  <line x1="880" y1="572" x2="909" y2="572" stroke="${t.arrowMain}" stroke-width="1.5" marker-start="url(#${uid}-arrow-main)" marker-end="url(#${uid}-arrow-main)"/>

  <!-- ====================================================================== -->
  <!-- LEGEND BAR                                                             -->
  <!-- ====================================================================== -->
  <rect x="16" y="696" width="1088" height="32" rx="5" fill="${t.legendBg}" stroke="${t.legendBorder}" stroke-width="1"/>
  <text x="30" y="716" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.5" font-weight="700" letter-spacing="0.05em" fill="${t.railLabel}">LEGEND</text>

  <line x1="92" y1="712" x2="122" y2="712" stroke="${t.arrowMain}" stroke-width="1.8" marker-end="url(#${uid}-arrow-main)"/>
  <text x="130" y="716" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.5" fill="${t.legendText}">Job / Image / Cache Flow</text>

  <line x1="274" y1="712" x2="304" y2="712" stroke="${t.arrowCtrl}" stroke-width="1.5" stroke-dasharray="4 3" marker-end="url(#${uid}-arrow-ctrl)"/>
  <text x="312" y="716" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.5" fill="${t.legendText}">Control / IaC / Telemetry</text>

  <line x1="454" y1="712" x2="484" y2="712" stroke="${t.arrowSec}" stroke-width="1.5" stroke-dasharray="3 3" marker-end="url(#${uid}-arrow-sec)"/>
  <text x="492" y="716" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.5" fill="${t.legendText}">Audited Operator Path (No SSH)</text>

  <rect x="676" y="705" width="22" height="14" rx="2" fill="${t.envBg}" stroke="${t.envBorder}" stroke-width="1.4" stroke-dasharray="4 2"/>
  <text x="706" y="716" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.5" fill="${t.legendText}">Trust / Network Perimeter</text>

  <rect x="854" y="705" width="22" height="14" rx="2" fill="${t.baseBg}" stroke="${t.baseBorder}" stroke-width="1"/>
  <text x="884" y="716" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="9.5" fill="${t.legendText}">Infrastructure Base</text>
</svg>
`.replace(/[ \t]+$/gm, '');
}
