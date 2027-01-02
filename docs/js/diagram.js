import {
  BASE_IMAGES,
  COMPONENTS,
  DEPLOYMENT_TARGETS,
  K8S_CONTAINER_MODES,
  RUNNERS,
  SIZING_TIERS
} from './catalog.js';
import {
  estimateMonthlyCost,
  getActiveVersionPins,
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

const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const THEMES = {
  light: {
    bg: '#f6f8fb',
    outerBorder: '#cbd5e1',
    gridStroke: 'rgba(148, 163, 184, 0.16)',

    headerBg: '#162432',
    headerText: '#ffffff',
    headerSub: '#cbd5e1',
    headerPillBg: '#24374a',
    headerPillBorder: '#475569',
    headerPillText: '#e2e8f0',

    railBg: '#eef2f6',
    railBorder: '#cbd5e1',
    railLabel: '#475569',

    cardBg: '#ffffff',
    cardBorder: '#94a3b8',
    cardExtrude: '#cbd5e1',
    cardTitle: '#0f172a',
    cardSub: '#334155',
    cardMuted: '#64748b',

    envPlaneFill: 'rgba(44, 89, 103, 0.07)',
    envPlaneBorder: '#2c5967',
    envTabBg: '#2c5967',
    envTabText: '#ffffff',

    guideLine: '#94a3b8',
    shadowFill: 'rgba(15, 23, 42, 0.10)',

    // Tier 3: External Cloud / Registry 3D slabs
    extTop: '#ffffff',
    extLeft: '#dbeafe',
    extRight: '#93c5fd',
    extStroke: '#1d4ed8',

    // Tier 2: Layer 1 (Orchestration & Autoscaling) 3D deck
    l1Top: '#f0f9ff',
    l1Left: '#bae6fd',
    l1Right: '#38bdf8',
    l1Stroke: '#0284c7',
    l1TagBg: '#0369a1',
    l1TagText: '#ffffff',

    // Edge gate cube
    edgeTop: '#fef3c7',
    edgeLeft: '#fcd34d',
    edgeRight: '#d97706',
    edgeStroke: '#b45309',
    edgeTitle: '#92400e',
    edgeSub: '#78350f',

    // Tier 1: Layer 2 (Runner Execution & Runtime) 3D deck
    l2Top: '#eef2ff',
    l2Left: '#c7d2fe',
    l2Right: '#818cf8',
    l2Stroke: '#4338ca',
    l2TagBg: '#3730a3',
    l2TagText: '#ffffff',
    netBorder: '#1d4ed8',

    // Mini 3D runner cubes on Layer 2
    cubeTop: '#60a5fa',
    cubeLeft: '#2563eb',
    cubeRight: '#1e40af',
    cubeStroke: '#1e3a8a',

    // Tier 0: Infrastructure Base 3D foundation slab
    baseTop: '#2b3b4e',
    baseLeft: '#1e293b',
    baseRight: '#0f172a',
    baseStroke: '#0f172a',
    basePillarTop: '#3b4f66',
    basePillarLeft: '#263547',
    basePillarRight: '#16202e',
    basePillarStroke: '#64748b',
    baseTitle: '#f8fafc',
    baseSub: '#cbd5e1',
    baseTagBg: '#0f172a',
    baseTagText: '#94a3b8',

    plaqueBg: 'rgba(255, 255, 255, 0.94)',
    plaqueBorder: '#cbd5e1',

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
    arrowSec: '#dc2626',
    arrowLabelBg: '#ffffff',
    arrowLabelText: '#1e293b',

    legendBg: '#ffffff',
    legendBorder: '#cbd5e1',
    legendText: '#334155'
  },
  dark: {
    bg: '#0d1117',
    outerBorder: '#30363d',
    gridStroke: 'rgba(88, 166, 255, 0.08)',

    headerBg: '#161b22',
    headerText: '#f0f6fc',
    headerSub: '#8b949e',
    headerPillBg: '#21262d',
    headerPillBorder: '#30363d',
    headerPillText: '#c9d1d9',

    railBg: '#121821',
    railBorder: '#30363d',
    railLabel: '#8b949e',

    cardBg: '#161b22',
    cardBorder: '#30363d',
    cardExtrude: '#21262d',
    cardTitle: '#f0f6fc',
    cardSub: '#c9d1d9',
    cardMuted: '#8b949e',

    envPlaneFill: 'rgba(56, 139, 253, 0.07)',
    envPlaneBorder: '#388bfd',
    envTabBg: '#1f6feb',
    envTabText: '#ffffff',

    guideLine: '#484f58',
    shadowFill: 'rgba(0, 0, 0, 0.42)',

    extTop: '#161f2e',
    extLeft: '#1b2b42',
    extRight: '#111b2b',
    extStroke: '#58a6ff',

    l1Top: '#112233',
    l1Left: '#0e304a',
    l1Right: '#091f30',
    l1Stroke: '#38bdf8',
    l1TagBg: '#0369a1',
    l1TagText: '#f0f9ff',

    edgeTop: '#2d2210',
    edgeLeft: '#4a3514',
    edgeRight: '#33240d',
    edgeStroke: '#d29922',
    edgeTitle: '#e3b341',
    edgeSub: '#d29922',

    l2Top: '#181c36',
    l2Left: '#252a54',
    l2Right: '#161938',
    l2Stroke: '#818cf8',
    l2TagBg: '#4338ca',
    l2TagText: '#eef2ff',
    netBorder: '#58a6ff',

    cubeTop: '#58a6ff',
    cubeLeft: '#1f6feb',
    cubeRight: '#114191',
    cubeStroke: '#79c0ff',

    baseTop: '#21262d',
    baseLeft: '#161b22',
    baseRight: '#0b0f14',
    baseStroke: '#484f58',
    basePillarTop: '#2d333b',
    basePillarLeft: '#21262d',
    basePillarRight: '#161b22',
    basePillarStroke: '#484f58',
    baseTitle: '#f0f6fc',
    baseSub: '#8b949e',
    baseTagBg: '#0d1117',
    baseTagText: '#8b949e',

    plaqueBg: 'rgba(22, 27, 34, 0.94)',
    plaqueBorder: '#30363d',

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
    arrowLabelBg: '#161b22',
    arrowLabelText: '#e6edf3',

    legendBg: '#161b22',
    legendBorder: '#30363d',
    legendText: '#8b949e'
  }
};

/**
 * Draw a crisp 2.5D isometric 3D slab (top diamond + left front bevel + right side bevel).
 */
function isoSlab({ cx, cy, rx, ry, h = 16, top, left, right, stroke, strokeWidth = 1.2, shadow = null, grid = null }) {
  const N = `${cx},${cy - ry}`;
  const E = `${cx + rx},${cy}`;
  const S = `${cx},${cy + ry}`;
  const W = `${cx - rx},${cy}`;
  const W2 = `${cx - rx},${cy + h}`;
  const S2 = `${cx},${cy + ry + h}`;
  const E2 = `${cx + rx},${cy + h}`;

  let svg = '<g>';
  if (shadow) {
    const sy = cy + h + 14;
    svg += `<polygon points="${cx},${sy - ry} ${cx + rx},${sy} ${cx},${sy + ry} ${cx - rx},${sy}" fill="${shadow}"/>`;
  }
  // Left front bevel
  svg += `<polygon points="${W} ${S} ${S2} ${W2}" fill="${left}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;
  // Right side bevel
  svg += `<polygon points="${S} ${E} ${E2} ${S2}" fill="${right}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;
  // Top isometric surface
  svg += `<polygon points="${N} ${E} ${S} ${W}" fill="${top}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;

  // Optional subtle isometric surface grid lines
  if (grid) {
    for (const f of [0.25, 0.5, 0.75]) {
      const x1 = cx - rx * (1 - f);
      const y1 = cy - ry * f;
      const x2 = cx + rx * f;
      const y2 = cy + ry * (1 - f);
      svg += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${grid}" stroke-width="0.75"/>`;

      const x3 = cx + rx * (1 - f);
      const y3 = cy - ry * f;
      const x4 = cx - rx * f;
      const y4 = cy + ry * (1 - f);
      svg += `<line x1="${x3.toFixed(1)}" y1="${y3.toFixed(1)}" x2="${x4.toFixed(1)}" y2="${y4.toFixed(1)}" stroke="${grid}" stroke-width="0.75"/>`;
    }
  }
  svg += '</g>';
  return svg;
}

/**
 * Draw a flat isometric diamond outline (used for trust/network perimeters).
 */
function isoDiamond({ cx, cy, rx, ry, fill = 'none', stroke, strokeWidth = 1.5, dash = '' }) {
  const pts = `${cx},${cy - ry} ${cx + rx},${cy} ${cx},${cy + ry} ${cx - rx},${cy}`;
  return `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" ${dash ? `stroke-dasharray="${dash}"` : ''} stroke-linejoin="round"/>`;
}

function renderBadge(x, y, text, bg, border, color, fontSize = 9) {
  const w = Math.max(46, Math.round(text.length * (fontSize * 0.62) + 14));
  return `<g>
  <rect x="${x}" y="${y}" width="${w}" height="18" rx="4" fill="${bg}" stroke="${border}" stroke-width="1"/>
  <text x="${x + w / 2}" y="${y + 12.2}" text-anchor="middle" font-family="${MONO}" font-size="${fontSize}" font-weight="700" fill="${color}">${esc(text)}</text>
</g>`;
}

function renderTabHeader(x, y, text, bg, color) {
  const w = Math.max(100, Math.round(text.length * 6.2 + 20));
  return `<g>
  <rect x="${x}" y="${y}" width="${w}" height="20" rx="4" fill="${bg}"/>
  <text x="${x + 10}" y="${y + 13.5}" font-family="${SANS}" font-size="9.8" font-weight="700" letter-spacing="0.04em" fill="${color}">${esc(text)}</text>
</g>`;
}

/**
 * 3D-extruded side rail card (subtle isometric depth lip at bottom-right).
 */
function renderIsoRailCard({ x, y, w, h, title, lines = [], badge = null, t, accentColor }) {
  const accent = accentColor || t.cardBorder;
  let body = `<g>
  <rect x="${x + 3}" y="${y + 4}" width="${w}" height="${h}" rx="6" fill="${t.cardExtrude}"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${t.cardBg}" stroke="${t.cardBorder}" stroke-width="1.2"/>
  <rect x="${x}" y="${y}" width="4" height="${h}" rx="2" fill="${accent}"/>
  <text x="${x + 12}" y="${y + 19}" font-family="${SANS}" font-size="11.2" font-weight="700" fill="${t.cardTitle}">${esc(title)}</text>`;
  let curY = y + 35;
  for (const line of lines) {
    const isMono = typeof line === 'object' && line.mono;
    const txt = typeof line === 'object' ? line.text : line;
    const fill = (typeof line === 'object' && line.color) ? line.color : t.cardSub;
    body += `\n  <text x="${x + 12}" y="${curY}" font-family="${isMono ? MONO : SANS}" font-size="${isMono ? 9.2 : 9.8}" fill="${fill}">${esc(txt)}</text>`;
    curY += 14.5;
  }
  if (badge) {
    body += `\n  ${renderBadge(x + 12, y + h - 25, badge.text, badge.bg, badge.border, badge.color, 8.6)}`;
  }
  body += '\n</g>';
  return body;
}

/**
 * Clean floating label plaque anchored onto an isometric deck.
 */
function renderDeckPlaque({ x, y, w, h, title, lines = [], t, accent = null }) {
  let svg = `<g>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${t.plaqueBg}" stroke="${t.plaqueBorder}" stroke-width="1"/>`;
  if (accent) {
    svg += `\n  <rect x="${x}" y="${y}" width="3.5" height="${h}" rx="2" fill="${accent}"/>`;
  }
  svg += `\n  <text x="${x + 10}" y="${y + 16}" font-family="${SANS}" font-size="10.5" font-weight="700" fill="${t.cardTitle}">${esc(title)}</text>`;
  let curY = y + 30;
  for (const line of lines) {
    const isMono = typeof line === 'object' && line.mono;
    const txt = typeof line === 'object' ? line.text : line;
    const fill = (typeof line === 'object' && line.color) ? line.color : t.cardSub;
    svg += `\n  <text x="${x + 10}" y="${curY}" font-family="${isMono ? MONO : SANS}" font-size="${isMono ? 8.8 : 9.3}" fill="${fill}">${esc(txt)}</text>`;
    curY += 13.5;
  }
  svg += '\n</g>';
  return svg;
}

function renderConnectorLabel(x, y, text, t) {
  const w = Math.max(44, Math.round(text.length * 5.6 + 12));
  return `<g>
  <rect x="${x - w / 2}" y="${y - 8}" width="${w}" height="16" rx="3" fill="${t.arrowLabelBg}" stroke="${t.railBorder}" stroke-width="0.9"/>
  <text x="${x}" y="${y + 3}" text-anchor="middle" font-family="${MONO}" font-size="8.6" font-weight="700" fill="${t.arrowLabelText}">${esc(text)}</text>
</g>`;
}

function buildTargetSpec(cfg) {
  const target = cfg.infra.deploymentTarget;
  const runnerMeta = RUNNERS[cfg.runner];
  const imgInfo = resolveImageReference(cfg);
  const tier = SIZING_TIERS[cfg.infra.tier] || SIZING_TIERS.production;

  const toolNames = cfg.components.map((id) => COMPONENTS[id]?.name || id);
  const toolSummary = toolNames.length === 0
    ? 'Minimal Base (Git + curl + jq)'
    : toolNames.length <= 3
      ? toolNames.join(', ')
      : `${toolNames.slice(0, 2).join(', ')} +${toolNames.length - 2} tools`;

  const ciLabelMap = {
    'github-runner': {
      platform: 'GitHub Actions Control Plane',
      endpoint: 'api.github.com · HTTPS 443',
      protocol: 'Outbound Long-Poll / ARC'
    },
    'gitlab-runner': {
      platform: 'GitLab CI/CD Control Plane',
      endpoint: 'gitlab.com / Self-Managed',
      protocol: 'glrt-* Token · Outbound 443'
    },
    'azure-devops-agent': {
      platform: 'Azure DevOps Pipelines',
      endpoint: 'dev.azure.com · HTTPS 443',
      protocol: 'Agent Pool · Outbound Poll'
    }
  };
  const ci = ciLabelMap[cfg.runner];

  if (target === 'aws' || target === 'aws-ec2') {
    const cost = estimateMonthlyCost(cfg);
    const isSingle = target === 'aws-ec2';
    return {
      envTitle: `AWS CLOUD PERIMETER · ${cfg.infra.region.toUpperCase()}`,
      netTitle: cfg.infra.privateNetwork ? 'VPC 10.0.0.0/16 · PRIVATE SUBNET' : 'VPC 10.0.0.0/16 · RUNNER SUBNET',
      securityPill: cfg.infra.privateNetwork ? 'SSH DISABLED · DENY INBOUND' : 'SG RESTRICTED',
      edgeTitle: cfg.infra.privateNetwork ? 'NAT GATEWAY + IGW EGRESS' : 'INTERNET GATEWAY EGRESS',
      edgeDetail: 'Outbound HTTPS 443 Only · VPC Flow Logs',
      layer1LeftTitle: isSingle ? 'AWS Single EC2 Host' : 'AWS Auto Scaling Group (ASG)',
      layer1LeftLines: [
        `${cost.instanceType} (${cost.archLabel}) · ${isSingle ? 'Single Host' : tier.name}`,
        cfg.infra.useSpot ? 'Spot Capacity (60-90% savings)' : 'On-Demand Capacity'
      ],
      layer1RightTitle: isSingle ? 'IMDSv2 & SSM Session Mgr' : 'Scale-to-Zero & Spot Hook',
      layer1RightLines: isSingle
        ? ['Fixed-cost single EC2 runner', 'Encrypted gp3 · No SSH ports']
        : [
            cfg.infra.scaleToZero ? 'min=0 · Target CPU 70%' : 'Warm Min Pool · CPU 70%',
            cfg.infra.useSpot ? 'IMDSv2 2-min Eviction Drain' : 'Graceful Scale-In Drain'
          ],
      sandboxTitle: 'Docker Engine (DinD)',
      sandboxLines: [
        'Ubuntu 24.04 + Docker',
        cfg.ephemeral ? 'Single-job clean sandbox' : 'Isolated job containers',
        'SIGTERM clean unregister'
      ],
      operatorLines: ['AWS SSM Session Manager', 'No SSH keys · No port 22', 'IAM-audited shell sessions'],
      iacLines: ['Stack Builder / Terraform', `aws/${cfg.runner}/`, 'terraform plan → apply'],
      identityLines: ['IAM Instance Profile', 'Least-privilege SSM + CW', 'AWS Secrets Mgr / TF_VAR'],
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
        { title: 'EC2 Multi-AZ', sub: `${cost.instanceType} · ${cfg.infra.useSpot ? 'Spot' : 'On-Demand'}` },
        { title: 'Encrypted EBS gp3', sub: '64 GB+ · AWS KMS' },
        { title: 'IMDSv2 & VPC', sub: 'Token Req · Flow Logs' }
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
      netTitle: cfg.infra.privateNetwork ? 'VNET 10.0.0.0/16 · PRIVATE SUBNET' : 'VNET 10.0.0.0/16 · RUNNER SUBNET',
      securityPill: cfg.infra.privateNetwork ? 'SSH DISABLED · NSG DENY INBOUND' : 'NSG RESTRICTED',
      edgeTitle: 'VNET NSG & OUTBOUND EGRESS',
      edgeDetail: 'Outbound HTTPS 443 Only · Zero Inbound',
      layer1LeftTitle: 'Azure VM Scale Set (VMSS)',
      layer1LeftLines: [
        `${cost.instanceType} · Flexible Zones 1-3`,
        cfg.infra.useSpot ? 'Spot Priority (60-90% savings)' : 'Regular Priority'
      ],
      layer1RightTitle: 'Autoscale & Spot Events',
      layer1RightLines: [
        cfg.infra.scaleToZero ? 'min=0 · CPU 70% / 30%' : 'Warm Pool · CPU 70% / 30%',
        cfg.infra.useSpot ? 'IMDS Scheduled Events Drain' : 'Graceful Scale-In Drain'
      ],
      sandboxTitle: 'Docker Engine (DinD)',
      sandboxLines: [
        'Ubuntu 24.04 + Docker',
        cfg.ephemeral ? 'Single-job clean sandbox' : 'Isolated job containers',
        'SIGTERM clean unregister'
      ],
      operatorLines: ['Azure Bastion / Serial', 'No SSH port 22 exposed', 'RBAC-audited access'],
      iacLines: ['Stack Builder / Terraform', `azure/${cfg.runner}/`, 'terraform plan → apply'],
      identityLines: ['System Managed Identity', 'Minimal Azure RBAC', 'Key Vault / TF_VAR'],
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
        { title: 'VMSS Zones 1-3', sub: `${cost.instanceType} · ${cfg.infra.useSpot ? 'Spot' : 'Standard'}` },
        { title: 'StandardSSD Disk', sub: '64 GB+ · Encrypted' },
        { title: 'IMDS & Cloud-Init', sub: 'Scheduled Events' }
      ],
      costBadge: `~$${cost.low}-${cost.high}/mo`,
      ci,
      runnerMeta,
      imgInfo,
      toolSummary
    };
  }

  if (target === 'kubernetes' || target === 'aws-eks' || target === 'azure-aks') {
    const k8s = cfg.infra.k8s;
    const modeMeta = K8S_CONTAINER_MODES[k8s.containerMode] || K8S_CONTAINER_MODES.kubernetes;
    const orchMap = {
      'github-runner': 'Actions Runner Controller (ARC)',
      'gitlab-runner': 'GitLab Runner Helm Operator',
      'azure-devops-agent': 'KEDA ScaledJob Controller'
    };
    const envPrefix = target === 'aws-eks'
      ? `AWS EKS (${cfg.infra.region.toUpperCase()}) · IRSA`
      : target === 'azure-aks'
        ? `AZURE AKS (${cfg.infra.region.toUpperCase()}) · WORKLOAD ID`
        : 'KUBERNETES CLUSTER';
    return {
      envTitle: `${envPrefix} · NS: ${k8s.namespace}`,
      netTitle: `NAMESPACE: ${k8s.namespace} · NETWORKPOLICY`,
      securityPill: k8s.containerMode === 'dind' ? 'ISOLATED CI NODES (DIND)' : 'ROOTLESS · NO PRIVILEGED PODS',
      edgeTitle: 'NETWORKPOLICY EGRESS BOUNDARY',
      edgeDetail: 'Outbound HTTPS 443 Only · No Ingress Required',
      layer1LeftTitle: orchMap[cfg.runner],
      layer1LeftLines: [
        `Namespace: ${k8s.namespace} · Max: ${k8s.maxReplicas} pods`,
        'Declarative Helm / CRD lifecycle'
      ],
      layer1RightTitle: 'Event-Driven Scale-to-Zero',
      layer1RightLines: [
        cfg.infra.scaleToZero ? `min=0 → max=${k8s.maxReplicas} pods` : `min=1 → max=${k8s.maxReplicas} pods`,
        'Instant pod teardown post-job'
      ],
      sandboxTitle: `Mode: ${modeMeta.id}`,
      sandboxLines: [
        k8s.containerMode === 'kubernetes' ? 'Sibling job pods (rootless)' : k8s.containerMode === 'dind' ? 'Privileged DinD sidecar' : 'Direct container exec',
        cfg.nonRoot ? 'runAsNonRoot: true' : 'Custom UID policy',
        'Ephemeral pod scratch vol.'
      ],
      operatorLines: ['kubectl logs / exec', 'RBAC-scoped namespace', 'No node SSH required'],
      iacLines: ['Stack Builder / Helm', `kubernetes/${cfg.runner}/`, 'helm upgrade --install'],
      identityLines: ['ServiceAccount / OIDC', 'K8s Secret / ESO', 'Zero tokens in Git'],
      obsActive: cfg.infra.centralizedLogging || cfg.infra.runnerMonitoring,
      obsLines: [
        'Cluster Log Collector',
        cfg.infra.runnerMonitoring ? 'Prometheus ServiceMonitor' : 'Pod / Controller Events',
        'Grafana / Alerting ready'
      ],
      cacheActive: cfg.infra.distributedCache,
      cacheLines: [
        cfg.infra.distributedCache ? 'S3 / Blob / RWX PVC' : 'PVC / Object Cache: Opt.',
        'Shared across job pods',
        'Ephemeral scratch storage'
      ],
      basePillars: [
        { title: 'K8s Worker Nodes', sub: `${cfg.platforms.join(' / ')} · CI Pool` },
        { title: 'containerd & CSI', sub: 'Ephemeral Pod Storage' },
        { title: 'API & Pod Security', sub: 'RBAC · Restricted PSA' }
      ],
      costBadge: `${cfg.infra.scaleToZero ? '0' : '1'}→${k8s.maxReplicas} pods`,
      ci,
      runnerMeta,
      imgInfo,
      toolSummary
    };
  }

  return {
    envTitle: 'DOCKER HOST PERIMETER · ON-PREM / VM',
    netTitle: 'HOST BRIDGE NETWORK · ISOLATION',
    securityPill: cfg.nonRoot ? 'NON-ROOT · ZERO INBOUND' : 'CONTAINER ISOLATION',
    edgeTitle: 'HOST NAT EGRESS INTERFACE',
    edgeDetail: 'Outbound HTTPS 443 Only · No Public Ports',
    layer1LeftTitle: 'Docker Compose Orchestrator',
    layer1LeftLines: ['docker-compose.yml · restart policy', 'Sibling host & spot scripts ready'],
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
    operatorLines: ['docker compose logs / ps', 'Local or VPN host admin', 'No public runner ports'],
    iacLines: ['Stack Builder / Compose', 'docker-compose.yml', 'docker compose up -d'],
    identityLines: ['.env / Host Secret Store', 'Runtime env injection', 'Never committed to Git'],
    obsActive: true,
    obsLines: ['Docker json-file / journald', 'Container healthcheck', 'Optional Prom / Grafana'],
    cacheActive: false,
    cacheLines: ['Local Docker Volumes', 'BuildKit layer cache', 'Host workspace mount'],
    basePillars: [
      { title: 'Linux Host OS', sub: `Ubuntu / Debian · ${cfg.platforms[0]}` },
      { title: 'Docker & BuildKit', sub: 'OCI Runtime · Volumes' },
      { title: 'Host Firewall', sub: 'Outbound-Only · Hardened' }
    ],
    costBadge: 'Self-Hosted',
    ci,
    runnerMeta,
    imgInfo,
    toolSummary
  };
}

/**
 * Generate a live, reactive Oracle-style 2.5D isometric architectural SVG
 * for the user's current Stack Builder configuration.
 */
export function generateArchitectureSvg(inputConfig, options = {}) {
  const cfg = normalizeConfig(inputConfig);
  const themeKey = options.theme === 'dark' ? 'dark' : 'light';
  const t = THEMES[themeKey];
  const spec = buildTargetSpec(cfg);
  const targetMeta = DEPLOYMENT_TARGETS[cfg.infra.deploymentTarget];
  const baseLabel = BASE_IMAGES[cfg.baseImage]?.id || cfg.baseImage;

  const title = `Self-Hosted DevOps Environment Architecture - ${spec.runnerMeta.shortName} on ${targetMeta.name}`;
  const subtitle = `Image: ${truncate(spec.imgInfo.ref, 56)}  ·  Arch: ${cfg.platforms.join(', ')}  ·  ${cfg.nonRoot ? 'Non-Root' : 'Root'} / ${cfg.ephemeral ? 'Ephemeral' : 'Persistent'}`;

  const activePins = cfg.pinVersions ? getActiveVersionPins(cfg) : null;
  const pinSummary = !cfg.pinVersions
    ? 'Rolling'
    : !activePins.applicable
      ? 'Prebuilt image'
      : activePins.pins.length > 0
        ? (() => {
            const customCount = activePins.pins.filter((p) => p.isCustom).length;
            return `${activePins.pins.length} ARGs${customCount ? ` (${customCount} custom)` : ''}`;
          })()
        : 'Pinned ARGs';

  return renderIsometricDiagramSvg({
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
      line1: truncate(spec.imgInfo.ref, 36),
      line2: 'Trivy · Syft SBOM · Cosign'
    },
    devLines: ['Git Push / Pull Request', 'Workflow / Pipeline Trigger', 'Status & Log Feedback'],
    iacLines: spec.iacLines,
    operatorLines: spec.operatorLines,
    auditLines: [
      `Non-root: ${cfg.nonRoot ? 'Enforced' : 'Disabled'}`,
      `Ephemeral: ${cfg.ephemeral ? 'Single-job' : 'Persistent'}`,
      `Pin Versions: ${pinSummary}`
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
    runnerTitle: `${spec.runnerMeta.shortName} Runner Fleet`,
    runnerLines: [
      { text: `${baseLabel} · ${cfg.platforms.join(', ')}`, mono: true },
      `Tools: ${truncate(spec.toolSummary, 32)}`,
      { text: `${cfg.nonRoot ? 'USER runner' : 'root'} · ${cfg.ephemeral ? 'ephemeral' : 'persistent'}`, mono: true, color: t.cardMuted }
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
 * Generate the canonical multi-cloud / multi-target isometric reference architecture SVG
 * used in ARCHITECTURE.md and documentation.
 */
export function generateReferenceArchitectureSvg(options = {}) {
  const themeKey = options.theme === 'dark' ? 'dark' : 'light';
  const t = THEMES[themeKey];

  return renderIsometricDiagramSvg({
    t,
    title: 'Self-Hosted DevOps - Environment Reference Architecture',
    subtitle: 'Isometric Multi-Cloud & Kubernetes Runner Platform  ·  Zero Inbound Exposure  ·  Scale-to-Zero  ·  Ephemeral Execution',
    headerBadges: ['GH / GL / AZDO', 'AWS · AZURE · K8S · DOCKER', 'ZERO-TRUST'],
    ciBox: {
      title: 'CI/CD Control Planes',
      line1: 'GitHub · GitLab · Azure DevOps',
      line2: 'Outbound-Only HTTPS 443 Poll'
    },
    regBox: {
      title: 'Registries & Supply Chain',
      line1: 'ghcr.io/fok666/* · Docker Hub',
      line2: 'Multi-Arch · Trivy · Syft · Cosign'
    },
    devLines: ['Git Push / Pull Request', 'Pipeline & Workflow Events', 'Live Job Logs & Status'],
    iacLines: ['Interactive Stack Builder', 'Terraform (AWS / Azure)', 'Helm / KEDA / Compose'],
    operatorLines: ['AWS SSM Session Manager', 'Azure Bastion / kubectl', 'Zero SSH · No Port 22'],
    auditLines: ['Zero Hardcoded Secrets', 'Plan Before Mutate', 'Non-Root & Ephemeral'],
    envTitle: 'ENVIRONMENT (AWS / AZURE / K8S / DOCKER)',
    netTitle: 'NETWORK PERIMETER (PRIVATE VPC / VNET / K8S NS)',
    securityPill: 'SSH DISABLED · DENY INBOUND',
    edgeTitle: 'CONTROLLED EGRESS EDGE',
    edgeDetail: 'NAT · NSG · NetworkPolicy · HTTPS 443 Only',
    layer1LeftTitle: 'Autoscaling & Orchestration',
    layer1LeftLines: ['AWS ASG · Azure VMSS Flexible', 'K8s ARC / GitLab Helm / KEDA'],
    layer1RightTitle: 'Scale-to-Zero & Spot',
    layer1RightLines: ['Scale 0→N (CPU 70% / Queue)', 'Spot Eviction + Graceful Drain'],
    runnerTitle: 'Hardened Runner Fleet',
    runnerLines: [
      { text: 'minimal · k8s · iac · iac-pwsh · full', mono: true },
      'Ubuntu 24.04/26.04 · amd64/arm64',
      { text: 'non-root runner · ephemeral single-job', mono: true, color: t.cardMuted }
    ],
    sandboxTitle: 'Job Execution Sandbox',
    sandboxLines: ['K8s Pod Mode (rootless)', 'Docker / DinD (isolated)', 'SIGTERM clean unregister'],
    basePillars: [
      { title: 'Cloud & K8s Compute', sub: 'Multi-AZ EC2 · VMSS · Nodes' },
      { title: 'Encrypted Storage', sub: 'KMS EBS · SSD · CSI' },
      { title: 'Metadata & Hardening', sub: 'IMDSv2 · Pod Security' }
    ],
    identityLines: ['IAM Role / Managed Identity', 'K8s Secrets / ESO / OIDC', 'Zero Hardcoded Tokens'],
    obsActive: true,
    obsLines: ['CloudWatch / Log Analytics', 'VPC Flow Logs & Audit', 'Prometheus / Grafana'],
    cacheActive: true,
    cacheLines: ['S3 / Azure Blob / RWX PVC', 'Shared Ephemeral Cache', 'Encrypted Build Artifacts']
  });
}

function renderIsometricDiagramSvg(d) {
  const { t } = d;
  const uid = 'iso';
  const cx = 580;

  // Header right-aligned badges
  let badgeX = 1140;
  const headerBadgesSvg = [...d.headerBadges].reverse().map((text) => {
    const w = Math.max(54, Math.round(text.length * 6.3 + 18));
    badgeX -= w + 8;
    return `<g>
  <rect x="${badgeX}" y="15" width="${w}" height="22" rx="4" fill="${t.headerPillBg}" stroke="${t.headerPillBorder}" stroke-width="1"/>
  <text x="${badgeX + w / 2}" y="29.5" text-anchor="middle" font-family="${MONO}" font-size="9.2" font-weight="700" fill="${t.headerPillText}">${esc(text)}</text>
</g>`;
  }).join('\n');

  // 3 raised 3D isometric foundation pillars sitting on the Infrastructure Base slab (cy=618)
  const pillarCoords = [
    { x: cx - 152, y: 604 },
    { x: cx, y: 642 },
    { x: cx + 152, y: 604 }
  ];
  const basePillarsSvg = d.basePillars.map((p, idx) => {
    const pos = pillarCoords[idx];
    const slab = isoSlab({
      cx: pos.x,
      cy: pos.y,
      rx: 76,
      ry: 24,
      h: 12,
      top: t.basePillarTop,
      left: t.basePillarLeft,
      right: t.basePillarRight,
      stroke: t.basePillarStroke,
      strokeWidth: 1
    });
    return `${slab}
  <text x="${pos.x}" y="${pos.y - 2}" text-anchor="middle" font-family="${SANS}" font-size="9.8" font-weight="700" fill="${t.baseTitle}">${esc(p.title)}</text>
  <text x="${pos.x}" y="${pos.y + 10}" text-anchor="middle" font-family="${MONO}" font-size="8" fill="${t.baseSub}">${esc(truncate(p.sub, 24))}</text>`;
  }).join('\n');

  // 3 mini staggered 3D isometric runner container cubes on Layer 2 deck (left-top area)
  const runnerCubesSvg = [
    { x: 406, y: 402 },
    { x: 444, y: 390 },
    { x: 482, y: 402 }
  ].map((c) => isoSlab({
    cx: c.x,
    cy: c.y,
    rx: 17,
    ry: 7,
    h: 13,
    top: t.cubeTop,
    left: t.cubeLeft,
    right: t.cubeRight,
    stroke: t.cubeStroke,
    strokeWidth: 0.9
  })).join('\n');

  // 3D amber Egress Edge block sitting at the top-north of Layer 1 deck
  const egressCubeSvg = isoSlab({
    cx,
    cy: 222,
    rx: 156,
    ry: 28,
    h: 11,
    top: t.edgeTop,
    left: t.edgeLeft,
    right: t.edgeRight,
    stroke: t.edgeStroke,
    strokeWidth: 1.1
  });

  const secPillW = Math.max(130, Math.round(d.securityPill.length * 5.9 + 18));
  const secPillX = 876 - secPillW;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1160 800" width="1160" height="800" role="img" aria-label="${esc(d.title)}">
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

  <!-- Outer Blueprint Canvas -->
  <rect x="0.5" y="0.5" width="1159" height="799" rx="8" fill="${t.bg}" stroke="${t.outerBorder}" stroke-width="1"/>

  <!-- Top Header Banner -->
  <path d="M 8 0.5 H 1152 A 7.5 7.5 0 0 1 1159.5 8 V 52 H 0.5 V 8 A 7.5 7.5 0 0 1 8 0.5 Z" fill="${t.headerBg}"/>
  <text x="20" y="24" font-family="${SANS}" font-size="14" font-weight="700" fill="${t.headerText}">${esc(d.title)}</text>
  <text x="20" y="42" font-family="${MONO}" font-size="9.8" fill="${t.headerSub}">${esc(d.subtitle)}</text>
  ${headerBadgesSvg}

  <!-- ====================================================================== -->
  <!-- LEFT RAIL: USER TOUCH POINTS & INTERFACES                              -->
  <!-- ====================================================================== -->
  <rect x="16" y="66" width="198" height="674" rx="6" fill="${t.railBg}" stroke="${t.railBorder}" stroke-width="1" stroke-dasharray="4 3"/>
  <text x="28" y="83" font-family="${SANS}" font-size="9.5" font-weight="700" letter-spacing="0.06em" fill="${t.railLabel}">USER TOUCH POINTS</text>

  ${renderIsoRailCard({
    x: 26, y: 94, w: 174, h: 120,
    title: 'Developers',
    lines: d.devLines,
    badge: { text: 'GIT / HTTPS 443', bg: t.pillBg, border: t.railBorder, color: t.pillText },
    t, accentColor: t.arrowMain
  })}

  ${renderIsoRailCard({
    x: 26, y: 234, w: 174, h: 128,
    title: 'Platform Engineers',
    lines: d.iacLines,
    badge: { text: 'IAC / GITOPS', bg: t.pillBg, border: t.railBorder, color: t.pillText },
    t, accentColor: t.l1Stroke
  })}

  ${renderIsoRailCard({
    x: 26, y: 382, w: 174, h: 132,
    title: 'Operator Interface',
    lines: d.operatorLines,
    badge: { text: 'NO SSH · AUDITED', bg: t.secBg, border: t.secBorder, color: t.secText },
    t, accentColor: t.secBorder
  })}

  ${renderIsoRailCard({
    x: 26, y: 534, w: 174, h: 184,
    title: 'Governance & Policy',
    lines: [
      ...d.auditLines,
      { text: 'stack-spec.json contract', mono: true, color: t.cardMuted },
      { text: 'Error-mode preflight', color: t.cardMuted }
    ],
    badge: { text: 'LEAST PRIVILEGE', bg: t.okBg, border: t.okBorder, color: t.okText },
    t, accentColor: t.okBorder
  })}

  <!-- ====================================================================== -->
  <!-- RIGHT RAIL: ADJACENT COMPONENTS & SUPPORTING SERVICES                  -->
  <!-- ====================================================================== -->
  <rect x="946" y="66" width="198" height="674" rx="6" fill="${t.railBg}" stroke="${t.railBorder}" stroke-width="1" stroke-dasharray="4 3"/>
  <text x="958" y="83" font-family="${SANS}" font-size="9.5" font-weight="700" letter-spacing="0.06em" fill="${t.railLabel}">ADJACENT COMPONENTS</text>

  ${renderIsoRailCard({
    x: 956, y: 196, w: 174, h: 152,
    title: 'Identity & Secrets',
    lines: d.identityLines,
    badge: { text: 'ZERO HARDCODED SECRETS', bg: t.okBg, border: t.okBorder, color: t.okText },
    t, accentColor: t.okBorder
  })}

  ${renderIsoRailCard({
    x: 956, y: 374, w: 174, h: 156,
    title: 'Observability & Logs',
    lines: d.obsLines,
    badge: d.obsActive
      ? { text: 'TELEMETRY ACTIVE', bg: t.okBg, border: t.okBorder, color: t.okText }
      : { text: 'BASIC METRICS', bg: t.mutedBg, border: t.mutedBorder, color: t.mutedText },
    t, accentColor: d.obsActive ? t.l1Stroke : t.mutedBorder
  })}

  ${renderIsoRailCard({
    x: 956, y: 556, w: 174, h: 162,
    title: 'Build Cache & Artifacts',
    lines: d.cacheLines,
    badge: d.cacheActive
      ? { text: 'SHARED CACHE ON', bg: t.okBg, border: t.okBorder, color: t.okText }
      : { text: 'OPTIONAL ADD-ON', bg: t.warnBg, border: t.warnBorder, color: t.warnText },
    t, accentColor: d.cacheActive ? t.okBorder : t.warnBorder
  })}

  <!-- ====================================================================== -->
  <!-- CENTER STAGE: 2.5D ISOMETRIC STACKED ENVIRONMENT ARCHITECTURE          -->
  <!-- ====================================================================== -->

  <!-- Ground Footprint: Outer Deployment Environment Perimeter -->
  ${isoDiamond({ cx, cy: 636, rx: 344, ry: 108, fill: t.envPlaneFill, stroke: t.envPlaneBorder, strokeWidth: 1.8, dash: '7 4' })}
  ${renderTabHeader(228, 720, d.envTitle, t.envTabBg, t.envTabText)}

  <!-- Vertical Isometric Corner Elevation Guides (connecting Base -> Layer 2 -> Layer 1) -->
  <line x1="${cx - 280}" y1="278" x2="${cx - 280}" y2="618" stroke="${t.guideLine}" stroke-width="1" stroke-dasharray="3 4" opacity="0.65"/>
  <line x1="${cx + 280}" y1="278" x2="${cx + 280}" y2="618" stroke="${t.guideLine}" stroke-width="1" stroke-dasharray="3 4" opacity="0.65"/>
  <line x1="${cx}" y1="364" x2="${cx}" y2="546" stroke="${t.guideLine}" stroke-width="1" stroke-dasharray="3 4" opacity="0.5"/>

  <!-- TIER 0: INFRASTRUCTURE BASE / FOUNDATION PLINTH (3D Isometric Slab) -->
  ${isoSlab({
    cx,
    cy: 618,
    rx: 298,
    ry: 92,
    h: 24,
    top: t.baseTop,
    left: t.baseLeft,
    right: t.baseRight,
    stroke: t.baseStroke,
    strokeWidth: 1.4,
    grid: 'rgba(148, 163, 184, 0.14)'
  })}
  ${renderTabHeader(236, 540, 'BASE · INFRASTRUCTURE FOUNDATION', t.baseTagBg, t.baseTagText)}
  ${basePillarsSvg}

  <!-- TIER 1: LAYER 2 - RUNNER EXECUTION & RUNTIME (Floating 3D Isometric Deck) -->
  ${isoSlab({
    cx,
    cy: 452,
    rx: 292,
    ry: 90,
    h: 18,
    top: t.l2Top,
    left: t.l2Left,
    right: t.l2Right,
    stroke: t.l2Stroke,
    strokeWidth: 1.4,
    shadow: t.shadowFill,
    grid: t.gridStroke
  })}
  <!-- Inner Network & Isolation Perimeter Diamond on Layer 2 -->
  ${isoDiamond({ cx, cy: 452, rx: 274, ry: 82, fill: 'none', stroke: t.netBorder, strokeWidth: 1.3, dash: '5 3' })}
  ${renderTabHeader(236, 358, 'LAYER 2 · RUNNER EXECUTION & RUNTIME', t.l2TagBg, t.l2TagText)}
  ${renderBadge(secPillX, 359, d.securityPill, t.secBg, t.secBorder, t.secText, 8.8)}

  <!-- Mini 3D Isometric Runner Container Cubes -->
  ${runnerCubesSvg}

  <!-- Layer 2 Floating Plaques -->
  ${renderDeckPlaque({
    x: 344, y: 422, w: 234, h: 66,
    title: d.runnerTitle,
    lines: d.runnerLines,
    t, accent: t.l2Stroke
  })}
  ${renderDeckPlaque({
    x: 590, y: 422, w: 218, h: 66,
    title: d.sandboxTitle,
    lines: d.sandboxLines,
    t, accent: t.netBorder
  })}

  <!-- Network Perimeter Callout Pill on Front-Bottom of Layer 2 -->
  ${renderBadge(428, 500, d.netTitle, t.plaqueBg, t.netBorder, t.arrowMain, 8.4)}

  <!-- TIER 2: LAYER 1 - ORCHESTRATION, AUTOSCALING & EGRESS EDGE (Floating 3D Deck) -->
  ${isoSlab({
    cx,
    cy: 278,
    rx: 276,
    ry: 84,
    h: 16,
    top: t.l1Top,
    left: t.l1Left,
    right: t.l1Right,
    stroke: t.l1Stroke,
    strokeWidth: 1.4,
    shadow: t.shadowFill,
    grid: t.gridStroke
  })}
  ${renderTabHeader(236, 186, 'LAYER 1 · ORCHESTRATION & AUTOSCALING', t.l1TagBg, t.l1TagText)}

  <!-- Raised 3D Amber Controlled Egress Edge Block -->
  ${egressCubeSvg}
  <text x="${cx}" y="218" text-anchor="middle" font-family="${SANS}" font-size="9.8" font-weight="700" letter-spacing="0.03em" fill="${t.edgeTitle}">${esc(d.edgeTitle)}</text>
  <text x="${cx}" y="231" text-anchor="middle" font-family="${MONO}" font-size="8.2" fill="${t.edgeSub}">${esc(truncate(d.edgeDetail, 42))}</text>

  <!-- Layer 1 Floating Plaques -->
  ${renderDeckPlaque({
    x: 342, y: 262, w: 230, h: 52,
    title: d.layer1LeftTitle,
    lines: d.layer1LeftLines,
    t, accent: t.l1Stroke
  })}
  ${renderDeckPlaque({
    x: 586, y: 262, w: 230, h: 52,
    title: d.layer1RightTitle,
    lines: d.layer1RightLines,
    t, accent: t.edgeStroke
  })}

  <!-- TIER 3: FLOATING EXTERNAL INTERFACES (3D Isometric Cloud & Registry Blocks) -->
  ${isoSlab({
    cx: 434,
    cy: 108,
    rx: 134,
    ry: 38,
    h: 12,
    top: t.extTop,
    left: t.extLeft,
    right: t.extRight,
    stroke: t.extStroke,
    strokeWidth: 1.3,
    shadow: t.shadowFill
  })}
  <text x="434" y="96" text-anchor="middle" font-family="${SANS}" font-size="10.8" font-weight="700" fill="${t.cardTitle}">${esc(d.ciBox.title)}</text>
  <text x="434" y="110" text-anchor="middle" font-family="${MONO}" font-size="8.8" fill="${t.cardSub}">${esc(truncate(d.ciBox.line1, 30))}</text>
  <text x="434" y="123" text-anchor="middle" font-family="${SANS}" font-size="8.8" fill="${t.cardMuted}">${esc(truncate(d.ciBox.line2, 32))}</text>

  ${isoSlab({
    cx: 726,
    cy: 108,
    rx: 134,
    ry: 38,
    h: 12,
    top: t.extTop,
    left: t.extLeft,
    right: t.extRight,
    stroke: t.extStroke,
    strokeWidth: 1.3,
    shadow: t.shadowFill
  })}
  <text x="726" y="96" text-anchor="middle" font-family="${SANS}" font-size="10.8" font-weight="700" fill="${t.cardTitle}">${esc(d.regBox.title)}</text>
  <text x="726" y="110" text-anchor="middle" font-family="${MONO}" font-size="8.6" fill="${t.cardSub}">${esc(truncate(d.regBox.line1, 30))}</text>
  <text x="726" y="123" text-anchor="middle" font-family="${SANS}" font-size="8.8" fill="${t.cardMuted}">${esc(truncate(d.regBox.line2, 32))}</text>

  <!-- ====================================================================== -->
  <!-- INTER-LAYER & RAIL CONNECTORS                                          -->
  <!-- ====================================================================== -->
  <!-- CI/CD Control Plane <-> Egress Edge (Outbound HTTPS 443) -->
  <path d="M 484 148 V 172 H 532 V 196" fill="none" stroke="${t.arrowMain}" stroke-width="1.8" marker-start="url(#${uid}-arrow-main)" marker-end="url(#${uid}-arrow-main)"/>
  ${renderConnectorLabel(484, 166, 'HTTPS 443 (OUTBOUND)', t)}

  <!-- Container Registry -> Egress Edge (OCI Pull TLS) -->
  <path d="M 676 148 V 172 H 628 V 196" fill="none" stroke="${t.arrowMain}" stroke-width="1.8" marker-end="url(#${uid}-arrow-main)"/>
  ${renderConnectorLabel(676, 166, 'OCI PULL (TLS)', t)}

  <!-- Vertical inter-deck job/lifecycle flow arrows -->
  <line x1="${cx}" y1="316" x2="${cx}" y2="356" stroke="${t.arrowMain}" stroke-width="1.8" marker-end="url(#${uid}-arrow-main)"/>
  <line x1="${cx}" y1="522" x2="${cx}" y2="540" stroke="${t.arrowCtrl}" stroke-width="1.5" stroke-dasharray="3 2" marker-end="url(#${uid}-arrow-ctrl)"/>

  <!-- Left Rail User Touch Points -> Isometric Tiers -->
  <!-- Developers -> CI/CD Control Plane -->
  <path d="M 203 108 H 296" fill="none" stroke="${t.arrowMain}" stroke-width="1.6" marker-end="url(#${uid}-arrow-main)"/>
  <!-- Platform Engineers -> Layer 1 Orchestration -->
  <path d="M 203 278 H 300" fill="none" stroke="${t.arrowCtrl}" stroke-width="1.5" stroke-dasharray="4 3" marker-end="url(#${uid}-arrow-ctrl)"/>
  <!-- Operator Interface -> Layer 2 Runtime (Audited, No SSH) -->
  <path d="M 203 452 H 284" fill="none" stroke="${t.arrowSec}" stroke-width="1.5" stroke-dasharray="3 3" marker-end="url(#${uid}-arrow-sec)"/>
  <!-- Governance & Policy -> Ground Perimeter -->
  <path d="M 203 636 H 233" fill="none" stroke="${t.okBorder}" stroke-width="1.5" stroke-dasharray="4 3" marker-end="url(#${uid}-arrow-ctrl)"/>

  <!-- Isometric Tiers -> Right Rail Adjacent Components -->
  <!-- Layer 1/2 <-> Identity & Secrets -->
  <path d="M 858 278 H 952" fill="none" stroke="${t.arrowCtrl}" stroke-width="1.5" stroke-dasharray="4 3" marker-start="url(#${uid}-arrow-ctrl)" marker-end="url(#${uid}-arrow-ctrl)"/>
  <!-- Layer 2 -> Observability & Logs -->
  <path d="M 874 452 H 952" fill="none" stroke="${t.arrowCtrl}" stroke-width="1.5" stroke-dasharray="4 3" marker-end="url(#${uid}-arrow-ctrl)"/>
  <!-- Base / Runtime <-> Build Cache & Artifacts -->
  <path d="M 880 618 H 952" fill="none" stroke="${t.arrowMain}" stroke-width="1.5" marker-start="url(#${uid}-arrow-main)" marker-end="url(#${uid}-arrow-main)"/>

  <!-- ====================================================================== -->
  <!-- LEGEND BAR                                                             -->
  <!-- ====================================================================== -->
  <rect x="16" y="754" width="1128" height="32" rx="5" fill="${t.legendBg}" stroke="${t.legendBorder}" stroke-width="1"/>
  <text x="30" y="774" font-family="${SANS}" font-size="9.5" font-weight="700" letter-spacing="0.05em" fill="${t.railLabel}">LEGEND</text>

  <line x1="92" y1="770" x2="122" y2="770" stroke="${t.arrowMain}" stroke-width="1.8" marker-end="url(#${uid}-arrow-main)"/>
  <text x="130" y="774" font-family="${SANS}" font-size="9.5" fill="${t.legendText}">Job / Image / Cache Flow</text>

  <line x1="278" y1="770" x2="308" y2="770" stroke="${t.arrowCtrl}" stroke-width="1.5" stroke-dasharray="4 3" marker-end="url(#${uid}-arrow-ctrl)"/>
  <text x="316" y="774" font-family="${SANS}" font-size="9.5" fill="${t.legendText}">Control / IaC / Telemetry</text>

  <line x1="462" y1="770" x2="492" y2="770" stroke="${t.arrowSec}" stroke-width="1.5" stroke-dasharray="3 3" marker-end="url(#${uid}-arrow-sec)"/>
  <text x="500" y="774" font-family="${SANS}" font-size="9.5" fill="${t.legendText}">Audited Operator Path (No SSH)</text>

  <polygon points="700,762 714,768 700,774 686,768" fill="${t.envPlaneFill}" stroke="${t.envPlaneBorder}" stroke-width="1.3" stroke-dasharray="3 2"/>
  <text x="722" y="774" font-family="${SANS}" font-size="9.5" fill="${t.legendText}">Isometric Perimeter</text>

  <polygon points="866,761 880,767 866,773 852,767" fill="${t.l1Top}" stroke="${t.l1Stroke}" stroke-width="1.2"/>
  <text x="888" y="774" font-family="${SANS}" font-size="9.5" fill="${t.legendText}">Layered Platform Deck</text>

  <polygon points="1028,761 1042,767 1028,773 1014,767" fill="${t.baseTop}" stroke="${t.baseStroke}" stroke-width="1.2"/>
  <text x="1050" y="774" font-family="${SANS}" font-size="9.5" fill="${t.legendText}">Infra Base</text>
</svg>
`.replace(/[ \t]+$/gm, '');
}
