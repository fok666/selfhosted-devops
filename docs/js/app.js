import {
  BASE_IMAGES,
  CLOUD_PROVIDERS,
  COMPONENT_CATEGORIES,
  COMPONENTS,
  DEPLOYMENT_TARGETS,
  IMAGE_SOURCES,
  INFRA_OPTIONS,
  K8S_CONTAINER_MODES,
  PLATFORMS,
  PRESETS,
  RUNNERS,
  SECURITY_OPTIONS,
  SIZING_TIERS
} from './catalog.js';
import {
  estimateSizeMb,
  generateCiPipeline,
  generateCommands,
  generateDockerComposeStack,
  generateDockerfile,
  generateKubernetesStack,
  generateStackBlueprint,
  generateStackBundleFiles,
  generateTerraformStack,
  getActiveVersionPins,
  normalizeConfig,
  parseStackSpec,
  resolveComponents,
  resolveImageReference,
  sanitizeVersionPin
} from './generator.js';
import { highlightCode } from './highlight.js';
import { generateArchitectureSvg } from './diagram.js';
import { validateConfig } from './validator.js';
import { createZip } from './zip.js';

const state = {
  runner: 'github-runner',
  imageSource: 'fok666',
  fok666Profile: 'iac',
  fok666Registry: 'ghcr',
  baseImage: 'ubuntu:24.04',
  platforms: ['linux/amd64'],
  components: [...PRESETS.iac.components],
  imageTag: 'custom-iac',
  ephemeral: true,
  nonRoot: true,
  pinVersions: false,
  versionOverrides: {},
  extraAptPackages: '',
  searchQuery: '',
  activePreset: 'iac',
  diagramTheme: 'light',
  infra: {
    deploymentTarget: 'aws',
    cloud: 'aws',
    region: 'us-east-1',
    tier: 'production',
    projectName: '',
    scaleToZero: true,
    useSpot: true,
    privateNetwork: true,
    distributedCache: false,
    centralizedLogging: true,
    runnerMonitoring: false,
    k8s: {
      namespace: 'ci-runners',
      containerMode: 'kubernetes',
      minReplicas: 0,
      maxReplicas: 10
    }
  }
};

function $(id) {
  return document.getElementById(id);
}

function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.add('hidden'), 2400);
}

function formatSize(mb) {
  return mb >= 1000 ? `~${(mb / 1000).toFixed(1)} GB` : `~${mb} MB`;
}

function loadStateFromUrl() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('runner') && RUNNERS[params.get('runner')]) {
    state.runner = params.get('runner');
  }
  if (params.has('source') && IMAGE_SOURCES[params.get('source')]) {
    state.imageSource = params.get('source');
  }
  if (params.has('profile') && RUNNERS[state.runner].siblingRepo.profiles.includes(params.get('profile'))) {
    state.fok666Profile = params.get('profile');
  }
  if (params.has('registry') && ['ghcr', 'dockerhub'].includes(params.get('registry'))) {
    state.fok666Registry = params.get('registry');
  }
  if (params.has('base') && BASE_IMAGES[params.get('base')]) {
    state.baseImage = params.get('base');
  }
  if (params.has('platforms')) {
    const valid = PLATFORMS.map((p) => p.id);
    const parsed = params.get('platforms').split(',').filter((p) => valid.includes(p));
    if (parsed.length) state.platforms = parsed;
  }
  if (params.has('components')) {
    const raw = params.get('components').split(',').filter(Boolean);
    state.components = resolveComponents(raw);
    state.activePreset = detectPreset(state.components);
  }
  if (params.has('tag')) {
    state.imageTag = params.get('tag') || 'custom';
  }
  if (params.has('ephemeral')) {
    state.ephemeral = params.get('ephemeral') === '1';
  }
  if (params.has('nonRoot')) {
    state.nonRoot = params.get('nonRoot') !== '0';
  }
  if (params.has('pin')) {
    state.pinVersions = params.get('pin') === '1';
  }
  if (params.has('pins')) {
    const overrides = {};
    for (const pair of params.get('pins').split(',')) {
      const idx = pair.indexOf(':');
      if (idx > 0) {
        const arg = pair.slice(0, idx).trim();
        const val = pair.slice(idx + 1).trim();
        if (arg && val) overrides[arg] = val;
      }
    }
    state.versionOverrides = overrides;
    if (Object.keys(overrides).length > 0 && !params.has('pin')) {
      state.pinVersions = true;
    }
  }
  if (params.has('apt')) {
    state.extraAptPackages = params.get('apt');
  }
  if (params.has('cloud') && CLOUD_PROVIDERS[params.get('cloud')]) {
    state.infra.cloud = params.get('cloud');
    state.infra.deploymentTarget = params.get('cloud');
    state.infra.region = CLOUD_PROVIDERS[state.infra.cloud].defaultRegion;
  }
  if (params.has('target') && DEPLOYMENT_TARGETS[params.get('target')]) {
    state.infra.deploymentTarget = params.get('target');
    const inferredCloud =
      state.infra.deploymentTarget === 'azure' || state.infra.deploymentTarget === 'azure-aks'
        ? 'azure'
        : (state.infra.deploymentTarget === 'aws' || state.infra.deploymentTarget === 'aws-ec2' || state.infra.deploymentTarget === 'aws-eks'
          ? 'aws'
          : null);
    if (inferredCloud && CLOUD_PROVIDERS[inferredCloud]) {
      state.infra.cloud = inferredCloud;
      state.infra.region = CLOUD_PROVIDERS[inferredCloud].defaultRegion;
    }
  }
  if (params.has('s2z')) state.infra.scaleToZero = params.get('s2z') !== '0';
  if (params.has('k8sNs')) state.infra.k8s.namespace = params.get('k8sNs') || 'ci-runners';
  if (params.has('k8sMode') && K8S_CONTAINER_MODES[params.get('k8sMode')]) {
    state.infra.k8s.containerMode = params.get('k8sMode');
  }
  if (params.has('k8sMax')) {
    const n = Number(params.get('k8sMax'));
    if (n >= 1 && n <= 200) state.infra.k8s.maxReplicas = n;
  }
  if (params.has('region')) {
    const valid = CLOUD_PROVIDERS[state.infra.cloud].regions.map((r) => r.id);
    if (valid.includes(params.get('region'))) state.infra.region = params.get('region');
  }
  if (params.has('tier') && SIZING_TIERS[params.get('tier')]) {
    state.infra.tier = params.get('tier');
  }
  if (params.has('project')) {
    state.infra.projectName = params.get('project');
  }
  if (params.has('spot')) state.infra.useSpot = params.get('spot') !== '0';
  if (params.has('privnet')) state.infra.privateNetwork = params.get('privnet') !== '0';
  if (params.has('cache')) state.infra.distributedCache = params.get('cache') === '1';
  if (params.has('logs')) state.infra.centralizedLogging = params.get('logs') !== '0';
  if (params.has('metrics')) state.infra.runnerMonitoring = params.get('metrics') === '1';
}

function buildShareUrl() {
  const cfg = normalizeConfig(state);
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('runner', cfg.runner);
  url.searchParams.set('source', cfg.imageSource);
  if (cfg.imageSource === 'fok666') {
    url.searchParams.set('profile', cfg.fok666Profile);
    url.searchParams.set('registry', cfg.fok666Registry);
  }
  url.searchParams.set('base', cfg.baseImage);
  url.searchParams.set('platforms', cfg.platforms.join(','));
  url.searchParams.set('components', cfg.components.join(','));
  url.searchParams.set('tag', cfg.imageTag);
  url.searchParams.set('ephemeral', cfg.ephemeral ? '1' : '0');
  if (!cfg.nonRoot) url.searchParams.set('nonRoot', '0');
  if (cfg.pinVersions) {
    url.searchParams.set('pin', '1');
    const activePins = getActiveVersionPins(cfg);
    const customPairs = activePins.pins
      .filter((p) => p.isCustom)
      .map((p) => `${p.arg}:${p.value}`);
    if (customPairs.length > 0) {
      url.searchParams.set('pins', customPairs.join(','));
    }
  }
  if (cfg.extraAptPackages.length) url.searchParams.set('apt', cfg.extraAptPackages.join(' '));
  url.searchParams.set('target', cfg.infra.deploymentTarget);
  if (['aws', 'azure', 'aws-ec2', 'aws-eks', 'azure-aks'].includes(cfg.infra.deploymentTarget)) {
    url.searchParams.set('cloud', cfg.infra.cloud);
    url.searchParams.set('region', cfg.infra.region);
    url.searchParams.set('tier', cfg.infra.tier);
  }
  if (['kubernetes', 'aws-eks', 'azure-aks'].includes(cfg.infra.deploymentTarget)) {
    url.searchParams.set('k8sNs', cfg.infra.k8s.namespace);
    url.searchParams.set('k8sMode', cfg.infra.k8s.containerMode);
    url.searchParams.set('k8sMax', String(cfg.infra.k8s.maxReplicas));
  }
  if (!cfg.infra.scaleToZero) url.searchParams.set('s2z', '0');
  if (state.infra.projectName.trim()) url.searchParams.set('project', cfg.infra.projectName);
  if (!cfg.infra.useSpot) url.searchParams.set('spot', '0');
  if (!cfg.infra.privateNetwork) url.searchParams.set('privnet', '0');
  if (cfg.infra.distributedCache) url.searchParams.set('cache', '1');
  if (!cfg.infra.centralizedLogging) url.searchParams.set('logs', '0');
  if (cfg.infra.runnerMonitoring) url.searchParams.set('metrics', '1');
  return url.toString();
}

function detectPreset(components) {
  const sorted = [...components].sort().join(',');
  for (const preset of Object.values(PRESETS)) {
    const presetSorted = [...resolveComponents(preset.components)].sort().join(',');
    if (sorted === presetSorted) return preset.id;
  }
  return null;
}

function getBestPractice(group, id) {
  if (group === 'runner') return RUNNERS[id]?.bestPractice || null;
  if (group === 'imageSource') return IMAGE_SOURCES[id]?.bestPractice || null;
  if (group === 'preset') return PRESETS[id]?.bestPractice || null;
  if (group === 'platform') return PLATFORMS.find((p) => p.id === id)?.bestPractice || null;
  if (group === 'baseImage') return BASE_IMAGES[id]?.bestPractice || null;
  if (group === 'component') return COMPONENTS[id]?.bestPractice || null;
  if (group === 'security') return SECURITY_OPTIONS[id] || null;
  if (group === 'cloud') return CLOUD_PROVIDERS[id]?.bestPractice || null;
  if (group === 'deployTarget') return DEPLOYMENT_TARGETS[id]?.bestPractice || null;
  if (group === 'k8sMode') return K8S_CONTAINER_MODES[id]?.bestPractice || null;
  if (group === 'tier') return SIZING_TIERS[id]?.bestPractice || null;
  if (group === 'infra') return INFRA_OPTIONS[id] || null;
  return null;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderBpTrigger(group, id, label) {
  return `<button type="button" class="bp-info-btn" data-bp-group="${escapeHtml(group)}" data-bp-id="${escapeHtml(id)}" aria-label="Best practice reference for ${escapeHtml(label)}">i</button>`;
}

const tooltipState = {
  activeBtn: null,
  pinned: false,
  hideTimer: null
};

function positionTooltip(triggerEl, tooltipEl) {
  const rect = triggerEl.getBoundingClientRect();
  const margin = 10;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  tooltipEl.style.left = '0px';
  tooltipEl.style.top = '0px';
  const tipRect = tooltipEl.getBoundingClientRect();

  let left = rect.left + rect.width / 2 - tipRect.width / 2;
  left = Math.max(margin, Math.min(left, vw - tipRect.width - margin));

  let top = rect.bottom + 8;
  if (top + tipRect.height > vh - margin) {
    top = Math.max(margin, rect.top - tipRect.height - 8);
  }

  tooltipEl.style.left = `${Math.round(left)}px`;
  tooltipEl.style.top = `${Math.round(top)}px`;
}

function showTooltip(btn, { pin = false } = {}) {
  const bp = getBestPractice(btn.dataset.bpGroup, btn.dataset.bpId);
  if (!bp) return;

  clearTimeout(tooltipState.hideTimer);
  if (tooltipState.activeBtn && tooltipState.activeBtn !== btn) {
    tooltipState.activeBtn.setAttribute('aria-expanded', 'false');
  }

  const tooltipEl = $('bp-tooltip');
  tooltipEl.innerHTML = `
    <span class="bp-tooltip-standard">${escapeHtml(bp.standard)}</span>
    <p class="bp-tooltip-summary">${escapeHtml(bp.summary)}</p>
    <a class="bp-tooltip-link" href="${escapeHtml(bp.refUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(bp.refLabel)} ↗</a>
  `;
  tooltipEl.classList.remove('hidden');
  tooltipEl.setAttribute('aria-hidden', 'false');
  btn.setAttribute('aria-expanded', 'true');

  tooltipState.activeBtn = btn;
  tooltipState.pinned = pin;
  positionTooltip(btn, tooltipEl);
}

function hideTooltip(immediate = false) {
  clearTimeout(tooltipState.hideTimer);
  const doHide = () => {
    const tooltipEl = $('bp-tooltip');
    tooltipEl.classList.add('hidden');
    tooltipEl.setAttribute('aria-hidden', 'true');
    if (tooltipState.activeBtn) {
      tooltipState.activeBtn.setAttribute('aria-expanded', 'false');
    }
    tooltipState.activeBtn = null;
    tooltipState.pinned = false;
  };
  if (immediate) {
    doHide();
  } else {
    tooltipState.hideTimer = setTimeout(doHide, 160);
  }
}

function initTooltips() {
  const tooltipEl = $('bp-tooltip');

  document.addEventListener('mouseover', (e) => {
    const btn = e.target.closest('.bp-info-btn');
    if (btn && !tooltipState.pinned) {
      showTooltip(btn, { pin: false });
    }
  });

  document.addEventListener('mouseout', (e) => {
    const btn = e.target.closest('.bp-info-btn');
    if (btn && !tooltipState.pinned) {
      hideTooltip(false);
    }
  });

  document.addEventListener('focusin', (e) => {
    const btn = e.target.closest('.bp-info-btn');
    if (btn) {
      showTooltip(btn, { pin: false });
    }
  });

  document.addEventListener('focusout', (e) => {
    const btn = e.target.closest('.bp-info-btn');
    if (btn && !tooltipState.pinned) {
      const next = e.relatedTarget;
      if (!next || !tooltipEl.contains(next)) {
        hideTooltip(false);
      }
    }
  });

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.bp-info-btn');
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
      if (tooltipState.activeBtn === btn && tooltipState.pinned) {
        hideTooltip(true);
      } else {
        showTooltip(btn, { pin: true });
      }
      return;
    }
    if (!tooltipEl.contains(e.target) && tooltipState.activeBtn) {
      hideTooltip(true);
    }
  });

  tooltipEl.addEventListener('mouseenter', () => {
    clearTimeout(tooltipState.hideTimer);
  });

  tooltipEl.addEventListener('mouseleave', () => {
    if (!tooltipState.pinned) {
      hideTooltip(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && tooltipState.activeBtn) {
      const prev = tooltipState.activeBtn;
      hideTooltip(true);
      prev.focus();
    }
  });

  window.addEventListener('scroll', () => {
    if (tooltipState.activeBtn) {
      positionTooltip(tooltipState.activeBtn, tooltipEl);
    }
  }, { passive: true });

  window.addEventListener('resize', () => {
    if (tooltipState.activeBtn) {
      positionTooltip(tooltipState.activeBtn, tooltipEl);
    }
  }, { passive: true });
}

function renderRunners() {
  const container = $('runner-grid');
  container.innerHTML = '';
  for (const runner of Object.values(RUNNERS)) {
    const btn = document.createElement('div');
    btn.className = `runner-option${state.runner === runner.id ? ' selected' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('tabindex', '0');
    btn.setAttribute('aria-checked', String(state.runner === runner.id));
    btn.innerHTML = `
      <div class="runner-top">
        <span class="runner-badge">${runner.badge}</span>
        ${renderBpTrigger('runner', runner.id, runner.name)}
      </div>
      <span class="runner-title">${runner.name}</span>
      <span class="runner-desc">${runner.description}</span>
    `;
    const selectRunner = () => {
      state.runner = runner.id;
      renderRunners();
      renderImageSources();
      renderVersionPins();
      renderOutputs();
    };
    btn.addEventListener('click', (e) => {
      if (e.target.closest('.bp-info-btn')) return;
      selectRunner();
    });
    btn.addEventListener('keydown', (e) => {
      if (e.target.closest('.bp-info-btn')) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectRunner();
      }
    });
    container.appendChild(btn);
  }
}

function renderImageSources() {
  const runnerMeta = RUNNERS[state.runner];
  const siblingLink = $('sibling-repo-link');
  if (siblingLink) {
    siblingLink.href = runnerMeta.siblingRepo.url;
    siblingLink.textContent = `fok666/${runnerMeta.siblingRepo.name} ↗`;
  }

  const grid = $('image-source-grid');
  grid.innerHTML = '';
  for (const src of Object.values(IMAGE_SOURCES)) {
    const selected = state.imageSource === src.id;
    const card = document.createElement('div');
    card.className = `runner-option${selected ? ' selected' : ''}`;
    card.setAttribute('role', 'radio');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-checked', String(selected));
    card.innerHTML = `
      <div class="runner-top">
        <span class="runner-badge">${src.badge}</span>
        ${renderBpTrigger('imageSource', src.id, src.name)}
      </div>
      <span class="runner-title">${src.name}</span>
      <span class="runner-desc">${src.desc}</span>
    `;
    const selectSource = () => {
      state.imageSource = src.id;
      if (src.id === 'fok666' && PRESETS[state.fok666Profile]) {
        state.components = resolveComponents(PRESETS[state.fok666Profile].components);
        state.activePreset = state.fok666Profile;
      } else if (src.id === 'vendor') {
        state.components = [];
        state.activePreset = 'minimal';
      }
      renderImageSources();
      renderPresets();
      renderComponents();
      renderVersionPins();
      renderOutputs();
    };
    card.addEventListener('click', (e) => {
      if (e.target.closest('.bp-info-btn')) return;
      selectSource();
    });
    card.addEventListener('keydown', (e) => {
      if (e.target.closest('.bp-info-btn')) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectSource();
      }
    });
    grid.appendChild(card);
  }

  const fokPanel = $('fok666-source-options');
  const vendorPanel = $('vendor-source-options');
  fokPanel.classList.toggle('hidden', state.imageSource !== 'fok666');
  vendorPanel.classList.toggle('hidden', state.imageSource !== 'vendor');

  if (state.imageSource === 'fok666') {
    $('fok666-profile-select').value = state.fok666Profile;
    $('fok666-registry-select').value = state.fok666Registry;
    const imgInfo = resolveImageReference(state);
    $('fok666-source-note').innerHTML = imgInfo.needsBuild
      ? `Extending prebuilt <code>${escapeHtml(imgInfo.baseRef)}</code> with your extra selected components.`
      : `Ready to deploy <code>${escapeHtml(imgInfo.baseRef)}</code> directly - no Docker build needed!`;
  }

  if (state.imageSource === 'vendor') {
    const vendor = runnerMeta.vendorImage;
    $('vendor-source-note').innerHTML = `<strong>${escapeHtml(vendor.label)}:</strong> ${escapeHtml(vendor.note)} <a href="${escapeHtml(vendor.docsUrl)}" target="_blank" rel="noopener noreferrer">Official Docs ↗</a>`;
  }
}

function renderPresets() {
  const container = $('preset-row');
  container.innerHTML = '';
  for (const preset of Object.values(PRESETS)) {
    const chip = document.createElement('div');
    chip.className = `preset-chip${state.activePreset === preset.id ? ' active' : ''}`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-btn${state.activePreset === preset.id ? ' active' : ''}`;
    btn.title = preset.desc;
    btn.textContent = preset.name;
    btn.addEventListener('click', () => {
      state.components = resolveComponents(preset.components);
      state.activePreset = preset.id;
      state.imageTag = `custom-${preset.id}`;
      $('image-tag-input').value = state.imageTag;
      renderPresets();
      renderComponents();
      renderVersionPins();
      renderOutputs();
    });

    chip.appendChild(btn);
    chip.insertAdjacentHTML('beforeend', renderBpTrigger('preset', preset.id, `${preset.name} preset`));
    container.appendChild(chip);
  }
}

function renderPlatformsAndBase() {
  const list = $('platform-list');
  list.innerHTML = '';
  for (const platform of PLATFORMS) {
    const label = document.createElement('label');
    label.className = 'platform-item';
    const checked = state.platforms.includes(platform.id);
    label.innerHTML = `
      <input type="checkbox" value="${platform.id}" ${checked ? 'checked' : ''} />
      <span class="platform-body">
        <span class="platform-top">
          <strong>${platform.label}</strong>
          ${renderBpTrigger('platform', platform.id, platform.label)}
        </span>
        <small>${platform.desc}</small>
      </span>
    `;
    const checkbox = label.querySelector('input');
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        if (!state.platforms.includes(platform.id)) {
          state.platforms.push(platform.id);
        }
      } else if (state.platforms.length > 1) {
        state.platforms = state.platforms.filter((p) => p !== platform.id);
      } else {
        checkbox.checked = true;
        showToast('At least one target platform must be selected.');
        return;
      }
      renderOutputs();
    });
    list.appendChild(label);
  }

  const select = $('base-image-select');
  select.innerHTML = '';
  for (const base of Object.values(BASE_IMAGES)) {
    const opt = document.createElement('option');
    opt.value = base.id;
    opt.textContent = base.label;
    opt.selected = state.baseImage === base.id;
    select.appendChild(opt);
  }
  $('base-image-note').textContent = BASE_IMAGES[state.baseImage].note;
  updateBaseImageTooltipTrigger();
}

function updateBaseImageTooltipTrigger() {
  const btn = $('base-image-bp-btn');
  if (!btn) return;
  const base = BASE_IMAGES[state.baseImage];
  btn.dataset.bpId = state.baseImage;
  btn.setAttribute('aria-label', `Best practice reference for ${base.label}`);
}

function renderComponents() {
  const container = $('components-container');
  container.innerHTML = '';
  const q = state.searchQuery.trim().toLowerCase();

  for (const category of COMPONENT_CATEGORIES) {
    const items = Object.values(COMPONENTS).filter((c) => {
      if (c.category !== category.id) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.desc.toLowerCase().includes(q) ||
        category.name.toLowerCase().includes(q)
      );
    });
    if (items.length === 0) continue;

    const block = document.createElement('div');
    block.className = 'category-block';

    const allChecked = items.every((c) => state.components.includes(c.id));
    const head = document.createElement('div');
    head.className = 'category-head';
    head.innerHTML = `<h3 class="category-title">${category.name}</h3>`;

    const toggleAllBtn = document.createElement('button');
    toggleAllBtn.type = 'button';
    toggleAllBtn.className = 'btn-link';
    toggleAllBtn.textContent = allChecked ? 'Unselect group' : 'Select group';
    toggleAllBtn.addEventListener('click', () => {
      if (allChecked) {
        const toRemove = new Set(items.map((i) => i.id));
        state.components = state.components.filter((id) => !toRemove.has(id));
      } else {
        state.components = resolveComponents([...state.components, ...items.map((i) => i.id)]);
      }
      state.activePreset = detectPreset(state.components);
      renderPresets();
      renderComponents();
      renderVersionPins();
      renderOutputs();
    });
    head.appendChild(toggleAllBtn);
    block.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'component-grid';

    for (const comp of items) {
      const checked = state.components.includes(comp.id);
      const label = document.createElement('label');
      label.className = `component-item${checked ? ' checked' : ''}`;
      label.dataset.componentId = comp.id;
      const pinMeta = comp.versionPin;
      const rawOverride = pinMeta ? state.versionOverrides[pinMeta.arg] : '';
      const pinSanitized = rawOverride ? sanitizeVersionPin(rawOverride) : { valid: true, value: '' };
      const effectivePin = pinMeta ? (pinSanitized.valid && pinSanitized.value ? pinSanitized.value : pinMeta.default) : '';
      const isCustomPin = Boolean(pinMeta && pinSanitized.valid && pinSanitized.value && pinSanitized.value !== pinMeta.default);
      const versionPillHtml = checked && state.pinVersions && pinMeta
        ? `<span class="version-pill${isCustomPin ? ' is-custom' : ''}" data-version-pill-arg="${escapeHtml(pinMeta.arg)}" title="${escapeHtml(pinMeta.arg)}=${escapeHtml(effectivePin)}">${escapeHtml(effectivePin)}</span>`
        : '';
      label.innerHTML = `
        <input type="checkbox" ${checked ? 'checked' : ''} />
        <div class="component-meta">
          <div class="component-top">
            <span class="component-name">${comp.name}</span>
            <span class="component-top-right">
              <span class="control-badge-slot" data-badge-slot="component:${comp.id}"></span>
              ${versionPillHtml}
              <span class="size-pill">+${comp.sizeMb} MB</span>
              ${renderBpTrigger('component', comp.id, comp.name)}
            </span>
          </div>
          <span class="component-desc">${comp.desc}</span>
        </div>
      `;

      const input = label.querySelector('input');
      input.addEventListener('change', () => {
        if (input.checked) {
          state.components = resolveComponents([...state.components, comp.id]);
        } else {
          // Also remove components that depend on this one
          const dependents = Object.values(COMPONENTS)
            .filter((c) => (c.requires || []).includes(comp.id))
            .map((c) => c.id);
          const removeSet = new Set([comp.id, ...dependents]);
          state.components = state.components.filter((id) => !removeSet.has(id));
        }
        state.activePreset = detectPreset(state.components);
        renderPresets();
        renderComponents();
        renderVersionPins();
        renderOutputs();
      });

      grid.appendChild(label);
    }

    block.appendChild(grid);
    container.appendChild(block);
  }

  if (container.children.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'field-note';
    empty.textContent = `No components match "${state.searchQuery.trim()}".`;
    container.appendChild(empty);
  }
}

function updateVersionPinsHeader(activePins) {
  const pill = $('pin-versions-count-pill');
  const summaryEl = $('version-pins-summary');
  const copyBtn = $('copy-build-args-btn');
  const resetBtn = $('reset-version-pins-btn');

  const pinCount = activePins.pins.length;
  const customCount = activePins.pins.filter((p) => p.isCustom).length;

  if (pill) {
    if (!activePins.applicable) {
      pill.textContent = 'prebuilt';
      pill.className = 'pin-count-pill is-muted';
    } else if (pinCount === 0) {
      pill.textContent = '0 ARGs';
      pill.className = 'pin-count-pill is-muted';
    } else if (state.pinVersions) {
      pill.textContent = customCount > 0 ? `${pinCount} ARGs · ${customCount} custom` : `${pinCount} ARGs`;
      pill.className = `pin-count-pill${customCount > 0 ? ' is-custom' : ''}`;
    } else {
      pill.textContent = `${pinCount} pinnable`;
      pill.className = 'pin-count-pill is-muted';
    }
  }

  if (summaryEl) {
    if (!activePins.applicable) {
      summaryEl.textContent = activePins.reason;
    } else if (pinCount === 0) {
      summaryEl.textContent = 'No ARG-pinnable binary tools in the current selection (selected tools use APT/package managers).';
    } else {
      summaryEl.innerHTML = `Pinning <strong>${pinCount}</strong> tool${pinCount === 1 ? '' : 's'} via Dockerfile <code>ARG</code>${customCount > 0 ? ` (<strong>${customCount}</strong> customized)` : ''}`;
    }
  }

  if (copyBtn) {
    copyBtn.classList.toggle('hidden', !activePins.applicable || pinCount === 0);
  }
  if (resetBtn) {
    resetBtn.classList.toggle('hidden', customCount === 0);
  }
}

function renderVersionPins() {
  const panel = $('version-pins-panel');
  const grid = $('version-pins-grid');
  const footnote = $('version-pins-footnote');
  if (!panel || !grid || !footnote) return;

  const activePins = getActiveVersionPins(state);
  updateVersionPinsHeader(activePins);
  panel.classList.toggle('hidden', !state.pinVersions);

  grid.innerHTML = '';
  if (!state.pinVersions || !activePins.applicable || activePins.pins.length === 0) {
    grid.classList.add('hidden');
  } else {
    grid.classList.remove('hidden');
    for (const pin of activePins.pins) {
      const rawVal = Object.prototype.hasOwnProperty.call(state.versionOverrides, pin.arg)
        ? state.versionOverrides[pin.arg]
        : pin.defaultVersion;
      const check = sanitizeVersionPin(rawVal);
      const isInvalid = !check.valid;
      const isCustom = !isInvalid && check.value !== '' && check.value !== pin.defaultVersion;

      const row = document.createElement('div');
      row.className = `version-pin-row${isInvalid ? ' is-invalid' : (isCustom ? ' is-custom' : '')}`;
      row.dataset.pinArg = pin.arg;

      const meta = document.createElement('div');
      meta.className = 'version-pin-meta';
      meta.innerHTML = `
        <span class="version-pin-label" title="${escapeHtml(pin.label)}">${escapeHtml(pin.label)}</span>
        <span class="version-pin-arg" title="ARG ${escapeHtml(pin.arg)}">${escapeHtml(pin.arg)}</span>
      `;

      const inputWrap = document.createElement('div');
      inputWrap.className = 'version-pin-input-wrap';

      const input = document.createElement('input');
      input.type = 'text';
      input.className = `input version-pin-input${isInvalid ? ' is-invalid' : (isCustom ? ' is-custom' : '')}`;
      input.value = rawVal;
      input.placeholder = pin.defaultVersion;
      input.maxLength = 64;
      input.setAttribute('aria-label', `${pin.label} (${pin.arg}) version`);

      const resetRowBtn = document.createElement('button');
      resetRowBtn.type = 'button';
      resetRowBtn.className = `version-pin-reset${(isCustom || isInvalid) ? '' : ' hidden'}`;
      resetRowBtn.title = `Reset ${pin.arg} to default (${pin.defaultVersion})`;
      resetRowBtn.setAttribute('aria-label', `Reset ${pin.label} version to ${pin.defaultVersion}`);
      resetRowBtn.textContent = '↺';

      const applyInputUpdate = (nextRaw) => {
        const trimmed = nextRaw.trim();
        if (!trimmed || trimmed === pin.defaultVersion) {
          delete state.versionOverrides[pin.arg];
        } else {
          state.versionOverrides[pin.arg] = nextRaw;
        }
        const status = sanitizeVersionPin(nextRaw);
        const nowInvalid = !status.valid;
        const nowCustom = !nowInvalid && status.value !== '' && status.value !== pin.defaultVersion;
        row.classList.toggle('is-invalid', nowInvalid);
        row.classList.toggle('is-custom', nowCustom);
        input.classList.toggle('is-invalid', nowInvalid);
        input.classList.toggle('is-custom', nowCustom);
        resetRowBtn.classList.toggle('hidden', !(nowCustom || nowInvalid));

        // Sync Step 4 component pill in-place if visible
        const compPill = document.querySelector(`[data-version-pill-arg="${pin.arg}"]`);
        if (compPill) {
          const eff = !nowInvalid && status.value ? status.value : pin.defaultVersion;
          compPill.textContent = eff;
          compPill.title = `${pin.arg}=${eff}`;
          compPill.classList.toggle('is-custom', nowCustom);
        }

        updateVersionPinsHeader(getActiveVersionPins(state));
        renderOutputs();
      };

      input.addEventListener('input', (e) => applyInputUpdate(e.target.value));
      resetRowBtn.addEventListener('click', () => {
        input.value = pin.defaultVersion;
        applyInputUpdate(pin.defaultVersion);
      });

      inputWrap.appendChild(input);
      inputWrap.appendChild(resetRowBtn);
      row.appendChild(meta);
      row.appendChild(inputWrap);
      grid.appendChild(row);
    }
  }

  if (state.pinVersions && activePins.applicable && activePins.unpinnedComponents.length > 0) {
    const names = activePins.unpinnedComponents.map((c) => c.name).join(', ');
    footnote.textContent = `Managed via APT / package manager (not ARG-pinned): ${names}.`;
    footnote.classList.remove('hidden');
  } else {
    footnote.classList.add('hidden');
  }
}

function renderInfraControls() {
  const target = state.infra.deploymentTarget;
  const isCloudVm = target === 'aws' || target === 'azure' || target === 'aws-ec2';
  const isK8s = target === 'kubernetes' || target === 'aws-eks' || target === 'azure-aks';
  const isCloudCluster = target === 'aws-eks' || target === 'azure-aks';
  const isDocker = target === 'docker';

  const cloudGrid = $('cloud-grid');
  cloudGrid.innerHTML = '';
  for (const dt of Object.values(DEPLOYMENT_TARGETS)) {
    const selected = target === dt.id;
    const card = document.createElement('div');
    card.className = `runner-option${selected ? ' selected' : ''}`;
    card.setAttribute('role', 'radio');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-checked', String(selected));
    card.innerHTML = `
      <div class="runner-top">
        <span class="runner-badge">${dt.badge}</span>
        ${renderBpTrigger('deployTarget', dt.id, dt.name)}
      </div>
      <span class="runner-title">${dt.name}</span>
      <span class="runner-desc">${dt.desc}</span>
    `;
    const selectTarget = () => {
      state.infra.deploymentTarget = dt.id;
      const nextCloud = dt.id === 'azure' || dt.id === 'azure-aks'
        ? 'azure'
        : (dt.id === 'aws' || dt.id === 'aws-ec2' || dt.id === 'aws-eks' ? 'aws' : null);
      if (nextCloud && state.infra.cloud !== nextCloud) {
        state.infra.cloud = nextCloud;
        state.infra.region = CLOUD_PROVIDERS[nextCloud].defaultRegion;
      }
      if (dt.id === 'kubernetes' || dt.id === 'aws-eks' || dt.id === 'azure-aks') {
        state.infra.scaleToZero = true;
        $('infra-scale-to-zero-checkbox').checked = true;
      }
      renderInfraControls();
      renderOutputs();
    };
    card.addEventListener('click', (e) => {
      if (e.target.closest('.bp-info-btn')) return;
      selectTarget();
    });
    card.addEventListener('keydown', (e) => {
      if (e.target.closest('.bp-info-btn')) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectTarget();
      }
    });
    cloudGrid.appendChild(card);
  }

  // Toggle contextual sections
  $('cloud-region-wrap').classList.toggle('hidden', !(isCloudVm || isCloudCluster));
  $('tier-wrap').classList.toggle('hidden', !isCloudVm);
  $('k8s-options-panel').classList.toggle('hidden', !isK8s);
  $('toggle-scale-to-zero').classList.toggle('hidden', isDocker || target === 'aws-ec2');
  document.querySelectorAll('.cloud-only-toggle').forEach((el) => el.classList.toggle('hidden', !isCloudVm));
  document.querySelectorAll('.non-docker-toggle').forEach((el) => el.classList.toggle('hidden', isDocker));

  const regionSelect = $('cloud-region-select');
  regionSelect.innerHTML = '';
  for (const reg of CLOUD_PROVIDERS[state.infra.cloud].regions) {
    const opt = document.createElement('option');
    opt.value = reg.id;
    opt.textContent = reg.label;
    opt.selected = state.infra.region === reg.id;
    regionSelect.appendChild(opt);
  }

  // Kubernetes controls
  const k8sModeSelect = $('k8s-mode-select');
  k8sModeSelect.innerHTML = '';
  for (const mode of Object.values(K8S_CONTAINER_MODES)) {
    const opt = document.createElement('option');
    opt.value = mode.id;
    opt.textContent = mode.label;
    opt.selected = state.infra.k8s.containerMode === mode.id;
    k8sModeSelect.appendChild(opt);
  }
  $('k8s-mode-note').textContent = K8S_CONTAINER_MODES[state.infra.k8s.containerMode].note;
  const k8sBpBtn = $('k8s-mode-bp-btn');
  if (k8sBpBtn) k8sBpBtn.dataset.bpId = state.infra.k8s.containerMode;
  $('k8s-namespace-input').value = state.infra.k8s.namespace;
  $('k8s-max-replicas-input').value = String(state.infra.k8s.maxReplicas);

  const tierRow = $('tier-row');
  tierRow.innerHTML = '';
  for (const tier of Object.values(SIZING_TIERS)) {
    const active = state.infra.tier === tier.id;
    const chip = document.createElement('div');
    chip.className = `preset-chip${active ? ' active' : ''}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-btn${active ? ' active' : ''}`;
    btn.title = tier.desc;
    btn.textContent = tier.name;
    btn.addEventListener('click', () => {
      state.infra.tier = tier.id;
      if (tier.id === 'minimal') {
        state.infra.scaleToZero = true;
        $('infra-scale-to-zero-checkbox').checked = true;
      }
      renderInfraControls();
      renderOutputs();
    });
    chip.appendChild(btn);
    chip.insertAdjacentHTML('beforeend', renderBpTrigger('tier', tier.id, `${tier.name} tier`));
    tierRow.appendChild(chip);
  }
}

function applyVerificationFix(action) {
  if (action === 'clearInvalidApt') {
    const cfg = normalizeConfig(state);
    state.extraAptPackages = cfg.extraAptPackages.join(' ');
    $('extra-apt-input').value = state.extraAptPackages;
  } else if (action === 'enableNonRoot') {
    state.nonRoot = true;
    $('non-root-checkbox').checked = true;
  } else if (action === 'enableEphemeral') {
    state.ephemeral = true;
    $('ephemeral-checkbox').checked = true;
  } else if (action === 'enablePinVersions') {
    state.pinVersions = true;
    $('pin-versions-checkbox').checked = true;
    renderComponents();
    renderVersionPins();
  } else if (action === 'clearInvalidPins') {
    const { valid } = normalizeConfig(state).versionOverrides
      ? { valid: normalizeConfig(state).versionOverrides }
      : { valid: {} };
    state.versionOverrides = { ...valid };
    renderComponents();
    renderVersionPins();
  } else if (action === 'fixLatestTag') {
    state.imageTag = `custom-${state.activePreset || 'v1'}`;
    $('image-tag-input').value = state.imageTag;
  } else if (action === 'enablePrivateNetwork') {
    state.infra.privateNetwork = true;
    $('infra-private-checkbox').checked = true;
  } else if (action === 'enableLogging') {
    state.infra.centralizedLogging = true;
    $('infra-logging-checkbox').checked = true;
  } else if (action === 'enableCache') {
    state.infra.distributedCache = true;
    $('infra-cache-checkbox').checked = true;
  } else if (action === 'addTrivy') {
    state.components = resolveComponents([...state.components, 'trivy']);
    state.activePreset = detectPreset(state.components);
    renderPresets();
    renderComponents();
    renderVersionPins();
  } else if (action === 'setK8sModeKubernetes') {
    state.infra.k8s.containerMode = 'kubernetes';
    renderInfraControls();
  } else if (action === 'useFok666Source') {
    state.imageSource = 'fok666';
    renderImageSources();
    renderVersionPins();
  } else if (action === 'addKubectl') {
    state.components = resolveComponents([...state.components, 'kubectl']);
    state.activePreset = detectPreset(state.components);
    renderPresets();
    renderComponents();
    renderVersionPins();
  } else if (action === 'useSinglePlatform') {
    state.platforms = ['linux/amd64'];
    renderPlatformsAndBase();
  }
  renderOutputs();
  showToast('Applied recommended fix');
}

const SEVERITY_RANK = { error: 3, warning: 2, info: 1 };
let lastVerificationReport = null;

function resolveControlTarget(controlTarget) {
  if (!controlTarget) return null;
  if (controlTarget.componentId) {
    const compEl = document.querySelector(`.component-item[data-component-id="${controlTarget.componentId}"]`);
    if (!compEl) return null;
    return {
      container: compEl,
      focusEl: compEl.querySelector('input'),
      badgeSlot: compEl.querySelector(`[data-badge-slot="component:${controlTarget.componentId}"]`)
    };
  }
  if (controlTarget.elementId) {
    const el = $(controlTarget.elementId);
    if (!el) return null;
    const toggleItem = el.closest('.toggle-item');
    if (toggleItem) {
      return {
        container: toggleItem,
        focusEl: el,
        badgeSlot: toggleItem.querySelector('.toggle-top')
      };
    }
    const fieldGroup = el.closest('.field-group');
    if (fieldGroup) {
      return {
        container: fieldGroup,
        focusEl: el.matches('input, select, textarea, button') ? el : el.querySelector('input, select, button'),
        badgeSlot: fieldGroup.querySelector(`[data-badge-slot="${controlTarget.elementId}"]`)
      };
    }
    const card = el.closest('.card');
    return {
      container: card || el,
      focusEl: el.matches('input, select, textarea, button') ? el : el.querySelector('[tabindex], input, select, button'),
      badgeSlot: document.querySelector(`[data-badge-slot="${controlTarget.elementId}"]`)
    };
  }
  return null;
}

function flashElement(el, className, durationMs = 2400) {
  if (!el) return;
  el.classList.remove('control-locate-flash-error', 'control-locate-flash-warning', 'control-locate-flash-info', 'finding-flash');
  // Force reflow so re-clicking restarts the animation
  void el.offsetWidth;
  el.classList.add(className);
  clearTimeout(el._flashTimer);
  el._flashTimer = setTimeout(() => el.classList.remove(className), durationMs);
}

function focusVerificationFinding(findingId) {
  const details = $('verify-details');
  if (details) details.open = true;
  const item = document.querySelector(`.verify-item[data-finding-id="${findingId}"]`);
  if (!item) return;
  requestAnimationFrame(() => {
    item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    flashElement(item, 'finding-flash', 2000);
  });
}

function locateControlForFinding(finding) {
  const ct = finding?.controlTarget;
  if (!ct) return;
  // If targeting a component hidden by search filter, clear the filter first
  if (ct.componentId && !document.querySelector(`.component-item[data-component-id="${ct.componentId}"]`)) {
    state.searchQuery = '';
    $('component-search').value = '';
    renderComponents();
    if (lastVerificationReport) syncControlFindingBadges(lastVerificationReport);
  }
  const resolved = resolveControlTarget(ct);
  if (!resolved || !resolved.container) {
    showToast(`See ${ct.step}: ${ct.label}`);
    return;
  }
  resolved.container.scrollIntoView({ behavior: 'smooth', block: 'center' });
  flashElement(resolved.container, `control-locate-flash-${finding.severity}`, 2600);
  if (resolved.focusEl && typeof resolved.focusEl.focus === 'function') {
    resolved.focusEl.focus({ preventScroll: true });
  }
}

function syncControlFindingBadges(report) {
  document.querySelectorAll('.control-finding-badge').forEach((el) => el.remove());
  document.querySelectorAll('.has-finding-error, .has-finding-warning, .has-finding-info').forEach((el) => {
    el.classList.remove('has-finding-error', 'has-finding-warning', 'has-finding-info');
  });

  if (!report || !Array.isArray(report.findings)) return;

  const containerSeverity = new Map();
  for (const finding of report.findings) {
    const resolved = resolveControlTarget(finding.controlTarget);
    if (!resolved) continue;

    const prevRank = SEVERITY_RANK[containerSeverity.get(resolved.container)] || 0;
    if ((SEVERITY_RANK[finding.severity] || 0) > prevRank) {
      containerSeverity.set(resolved.container, finding.severity);
    }

    if (resolved.badgeSlot) {
      const badge = document.createElement('button');
      badge.type = 'button';
      badge.className = `control-finding-badge control-finding-badge-${finding.severity}`;
      badge.textContent = finding.id;
      badge.title = `${finding.id}: ${finding.title} — click to inspect in Verification panel`;
      badge.setAttribute('aria-label', `Inspect ${finding.id}: ${finding.title}`);
      badge.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        focusVerificationFinding(finding.id);
      });
      // Insert before .bp-info-btn if inside .toggle-top so info icon stays rightmost
      const infoBtn = resolved.badgeSlot.classList.contains('toggle-top')
        ? resolved.badgeSlot.querySelector('.bp-info-btn')
        : null;
      if (infoBtn) {
        resolved.badgeSlot.insertBefore(badge, infoBtn);
      } else {
        resolved.badgeSlot.appendChild(badge);
      }
    }
  }

  for (const [container, severity] of containerSeverity.entries()) {
    container.classList.add(`has-finding-${severity}`);
  }
}

function renderVerification(report) {
  lastVerificationReport = report;
  const pill = $('verify-status-pill');
  const countsEl = $('verify-counts');
  const listEl = $('verify-list');

  pill.className = `verify-pill verify-pill-${report.status}`;
  if (report.status === 'error') {
    pill.textContent = `${report.counts.error} Error${report.counts.error > 1 ? 's' : ''}`;
  } else if (report.status === 'warning') {
    pill.textContent = `${report.counts.warning} Warning${report.counts.warning > 1 ? 's' : ''}`;
  } else {
    pill.textContent = 'Verified';
  }

  const parts = [];
  if (report.counts.error) parts.push(`${report.counts.error} error`);
  if (report.counts.warning) parts.push(`${report.counts.warning} warn`);
  if (report.counts.info) parts.push(`${report.counts.info} info`);
  countsEl.textContent = parts.length ? parts.join(' · ') : '0 issues';

  listEl.innerHTML = '';
  if (report.findings.length === 0) {
    listEl.innerHTML = '<p class="verify-pass-msg">All security, network, and operational checks passed with no error modes detected.</p>';
    syncControlFindingBadges(report);
    return;
  }

  for (const finding of report.findings) {
    const item = document.createElement('div');
    item.className = `verify-item verify-item-${finding.severity}`;
    item.dataset.findingId = finding.id;
    const locateMarkup = finding.controlTarget
      ? `<button type="button" class="btn btn-ghost btn-sm verify-locate-btn" data-locate-finding="${escapeHtml(finding.id)}" title="Scroll to and highlight ${escapeHtml(finding.controlTarget.step)}: ${escapeHtml(finding.controlTarget.label)}">⌖ ${escapeHtml(finding.controlTarget.step)} · ${escapeHtml(finding.controlTarget.label)}</button>`
      : '';
    item.innerHTML = `
      <div class="verify-item-head">
        <span>
          <span class="verify-item-id">${escapeHtml(finding.id)}</span>
          <span class="verify-item-title">${escapeHtml(finding.title)}</span>
        </span>
      </div>
      <p class="verify-item-error-mode"><strong>Error mode:</strong> ${escapeHtml(finding.errorMode)}</p>
      <p class="verify-item-remediation"><strong>Fix:</strong> ${escapeHtml(finding.remediation)}</p>
      <div class="verify-item-actions">
        ${finding.fixAction ? `<button type="button" class="btn btn-secondary btn-sm" data-fix-action="${escapeHtml(finding.fixAction)}">${escapeHtml(finding.fixLabel || 'Apply fix')}</button>` : ''}
        ${locateMarkup}
        <a class="bp-tooltip-link" href="${escapeHtml(finding.refUrl)}" target="_blank" rel="noopener noreferrer">Docs ↗</a>
      </div>
    `;
    const fixBtn = item.querySelector('[data-fix-action]');
    if (fixBtn) {
      fixBtn.addEventListener('click', () => applyVerificationFix(fixBtn.dataset.fixAction));
    }
    const locateBtn = item.querySelector('[data-locate-finding]');
    if (locateBtn) {
      locateBtn.addEventListener('click', () => locateControlForFinding(finding));
    }
    listEl.appendChild(item);
  }

  syncControlFindingBadges(report);
}

function renderDiagramImage(container, svgUrl, altText) {
  if (!container) return;
  if (!svgUrl) {
    container.replaceChildren();
    return;
  }
  let img = container.querySelector('img.diagram-svg-img');
  if (!img) {
    img = document.createElement('img');
    img.className = 'diagram-svg-img';
    img.decoding = 'async';
    container.replaceChildren(img);
  }
  img.alt = altText;
  img.src = svgUrl;
}

function renderOutputs() {
  const cfg = normalizeConfig(state);
  const runnerMeta = RUNNERS[cfg.runner];
  const target = cfg.infra.deploymentTarget;
  const dockerfile = generateDockerfile(cfg);
  const commands = generateCommands(cfg);
  const tfStack = generateTerraformStack(cfg);
  const k8sStack = generateKubernetesStack(cfg);
  const dockerStack = generateDockerComposeStack(cfg);
  const ci = generateCiPipeline(cfg);
  const verification = validateConfig(cfg);
  const blueprint = generateStackBlueprint(cfg, verification);
  const sizeMb = estimateSizeMb(cfg);

  renderVerification(verification);

  // Refresh fok666 source note if active
  if (state.imageSource === 'fok666') {
    const imgInfo = resolveImageReference(cfg);
    $('fok666-source-note').innerHTML = imgInfo.needsBuild
      ? `Extending prebuilt <code>${escapeHtml(imgInfo.baseRef)}</code> with your extra selected components.`
      : `Ready to deploy <code>${escapeHtml(imgInfo.baseRef)}</code> directly - no Docker build needed!`;
  }

  // Stats bar
  $('stat-runner').textContent = runnerMeta.shortName;
  $('stat-platforms').textContent = cfg.platforms.join(', ');
  $('stat-components').textContent = String(cfg.components.length);
  $('stat-size').textContent = formatSize(sizeMb);
  if (target === 'kubernetes') {
    $('stat-cost').textContent = `K8s · ${k8sStack.scaleSummary.split(' ')[0]}→${cfg.infra.k8s.maxReplicas} pods`;
  } else if (target === 'docker') {
    $('stat-cost').textContent = 'Docker Compose';
  } else {
    $('stat-cost').textContent = `~$${tfStack.cost.low}-${tfStack.cost.high}/mo`;
  }

  // Extra apt feedback
  const aptFeedback = $('extra-apt-feedback');
  if (cfg.rejectedAptPackages.length > 0) {
    aptFeedback.textContent = `Ignored invalid package name(s): ${cfg.rejectedAptPackages.join(', ')}`;
    aptFeedback.classList.add('error');
  } else {
    aptFeedback.textContent = cfg.extraAptPackages.length
      ? `Adding ${cfg.extraAptPackages.length} apt package(s): ${cfg.extraAptPackages.join(', ')}`
      : 'Space-separated Debian/Ubuntu package names.';
    aptFeedback.classList.remove('error');
  }

  // Tab 1: Dockerfile (syntax highlighted; textContent preserves exact plain text)
  $('dockerfile-output').innerHTML = highlightCode(dockerfile, 'dockerfile');

  // Tab 1B: Live Oracle-style Environment Architecture Diagram
  const diagramSvg = generateArchitectureSvg(cfg, { theme: state.diagramTheme });
  const diagramAlt = `Self-Hosted DevOps Environment Architecture - ${runnerMeta.shortName} on ${DEPLOYMENT_TARGETS[target].name}`;
  const prevDiagramUrl = renderOutputs._lastDiagramUrl;
  const nextDiagramUrl = URL.createObjectURL(new Blob([diagramSvg], { type: 'image/svg+xml;charset=utf-8' }));
  renderOutputs._lastDiagramSvg = diagramSvg;
  renderOutputs._lastDiagramUrl = nextDiagramUrl;
  renderOutputs._lastDiagramAlt = diagramAlt;
  const diagramContainer = $('architecture-diagram-container');
  renderDiagramImage(diagramContainer, nextDiagramUrl, diagramAlt);
  const modalBody = $('diagram-modal-body');
  if (modalBody && !$('diagram-modal').classList.contains('hidden')) {
    renderDiagramImage(modalBody, nextDiagramUrl, diagramAlt);
  }
  if (prevDiagramUrl) {
    URL.revokeObjectURL(prevDiagramUrl);
  }
  const themeBtnLabel = state.diagramTheme === 'light' ? 'Dark Mode' : 'Light Mode';
  if ($('diagram-theme-btn')) $('diagram-theme-btn').textContent = themeBtnLabel;
  if ($('diagram-modal-theme-btn')) $('diagram-modal-theme-btn').textContent = themeBtnLabel;

  // Tab 2: Build & Run
  $('build-cmd-output').innerHTML = highlightCode(commands.buildCmd, 'bash');
  $('run-cmd-output').innerHTML = highlightCode(commands.runCmd, 'bash');
  $('tf-snippet-output').innerHTML = highlightCode(commands.tfSnippet, 'hcl');

  const envBody = $('env-table-body');
  envBody.innerHTML = '';
  for (const env of runnerMeta.envVars) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><code>${env.key}</code>${env.required ? '<span class="req-badge">required</span>' : ''}</td>
      <td>${env.desc}</td>
    `;
    envBody.appendChild(tr);
  }

  // Tab 3: Deploy Stack (adapts to AWS/Azure Terraform, Kubernetes ARC/Helm/KEDA, or Docker Compose)
  if (target === 'kubernetes') {
    $('tab-btn-terraform').textContent = 'Kubernetes';
    $('tf-file-pill').textContent = k8sStack.primaryFilename;
    $('download-tfvars-btn').textContent = 'Download YAML';
    $('deploy-cmd-heading').textContent = `Deploy on Kubernetes (${k8sStack.methodLabel})`;
    $('tfvars-output').innerHTML = highlightCode(k8sStack.primaryManifest, 'yaml');
    $('tf-deploy-cmd-output').innerHTML = highlightCode(k8sStack.deployCmd, 'bash');
    $('tf-cost-banner').innerHTML = `
      <span>Method: <strong>${escapeHtml(k8sStack.methodLabel)}</strong></span>
      <span>Scaling: <code>${escapeHtml(k8sStack.scaleSummary)}</code> · ns: <code>${escapeHtml(cfg.infra.k8s.namespace)}</code></span>
    `;
  } else if (target === 'docker') {
    $('tab-btn-terraform').textContent = 'Docker Compose';
    $('tf-file-pill').textContent = dockerStack.filename;
    $('download-tfvars-btn').textContent = 'Download Compose';
    $('deploy-cmd-heading').textContent = 'Deploy on Docker Host (Compose or Sibling Repo Scripts)';
    $('tfvars-output').innerHTML = highlightCode(dockerStack.composeYaml, 'yaml');
    $('tf-deploy-cmd-output').innerHTML = highlightCode(dockerStack.hostScriptCmd, 'bash');
    $('tf-cost-banner').innerHTML = `
      <span>Method: <strong>Docker Compose + ${escapeHtml(runnerMeta.siblingRepo.name)}</strong></span>
      <span>Image: <code>${escapeHtml(commands.effectiveRef)}</code></span>
    `;
  } else {
    $('tab-btn-terraform').textContent = 'Terraform Stack';
    $('tf-file-pill').textContent = `${tfStack.directory}/terraform.tfvars`;
    $('download-tfvars-btn').textContent = 'Download tfvars';
    $('deploy-cmd-heading').textContent = 'Deploy with Terraform';
    $('tfvars-output').innerHTML = highlightCode(tfStack.tfvars, 'hcl');
    $('tf-deploy-cmd-output').innerHTML = highlightCode(tfStack.deployCmd, 'bash');
    $('tf-cost-banner').innerHTML = `
      <span>Est. Monthly Cost: <strong>~$${tfStack.cost.low}–$${tfStack.cost.high}/mo</strong> (${escapeHtml(tfStack.cost.spotLabel)})</span>
      <span>Instance: <code>${escapeHtml(tfStack.cost.instanceType)}</code> · ${escapeHtml(tfStack.cost.archLabel)}</span>
    `;
  }

  // Tab 4: CI Pipeline
  $('ci-file-pill').textContent = ci.filename;
  $('ci-output').innerHTML = highlightCode(ci.content, 'yaml');

  // Tab 5: AI Blueprint
  $('blueprint-output').innerHTML = highlightCode(blueprint.json, 'json');
}

async function copyText(text, label = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    showToast('Clipboard blocked by browser - select and copy manually.');
  }
}

function downloadFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function bindEvents() {
  // Base image select
  $('base-image-select').addEventListener('change', (e) => {
    state.baseImage = e.target.value;
    $('base-image-note').textContent = BASE_IMAGES[state.baseImage].note;
    updateBaseImageTooltipTrigger();
    renderOutputs();
  });

  // Search filter
  $('component-search').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderComponents();
    if (lastVerificationReport) syncControlFindingBadges(lastVerificationReport);
  });

  // Clear all components
  $('clear-components-btn').addEventListener('click', () => {
    state.components = [];
    state.activePreset = 'minimal';
    state.imageTag = 'custom-minimal';
    $('image-tag-input').value = state.imageTag;
    renderPresets();
    renderComponents();
    renderVersionPins();
    renderOutputs();
  });

  // Tag, extra apt, security toggles
  $('image-tag-input').addEventListener('input', (e) => {
    state.imageTag = e.target.value;
    renderOutputs();
  });

  $('extra-apt-input').addEventListener('input', (e) => {
    state.extraAptPackages = e.target.value;
    renderVersionPins();
    renderOutputs();
  });

  $('non-root-checkbox').addEventListener('change', (e) => {
    state.nonRoot = e.target.checked;
    renderOutputs();
  });

  $('ephemeral-checkbox').addEventListener('change', (e) => {
    state.ephemeral = e.target.checked;
    renderOutputs();
  });

  $('pin-versions-checkbox').addEventListener('change', (e) => {
    state.pinVersions = e.target.checked;
    renderComponents();
    renderVersionPins();
    renderOutputs();
  });

  $('copy-build-args-btn').addEventListener('click', () => {
    const activePins = getActiveVersionPins(state);
    if (!activePins.applicable || activePins.pins.length === 0) {
      showToast('No active version pins to copy.');
      return;
    }
    const flags = activePins.pins.map((p) => `--build-arg ${p.arg}=${p.value}`).join(' \\\n  ');
    copyText(flags, `Copied ${activePins.pins.length} --build-arg flag${activePins.pins.length === 1 ? '' : 's'}!`);
  });

  $('reset-version-pins-btn').addEventListener('click', () => {
    const activePins = getActiveVersionPins(state);
    for (const pin of activePins.pins) {
      delete state.versionOverrides[pin.arg];
    }
    renderComponents();
    renderVersionPins();
    renderOutputs();
    showToast('Reset tool version pins to catalog defaults');
  });

  // Infrastructure & Terraform controls
  $('cloud-region-select').addEventListener('change', (e) => {
    state.infra.region = e.target.value;
    renderOutputs();
  });

  $('project-name-input').addEventListener('input', (e) => {
    state.infra.projectName = e.target.value;
    renderOutputs();
  });

  $('infra-spot-checkbox').addEventListener('change', (e) => {
    state.infra.useSpot = e.target.checked;
    renderOutputs();
  });

  $('fok666-profile-select').addEventListener('change', (e) => {
    state.fok666Profile = e.target.value;
    if (PRESETS[state.fok666Profile]) {
      state.components = resolveComponents(PRESETS[state.fok666Profile].components);
      state.activePreset = state.fok666Profile;
    }
    renderPresets();
    renderComponents();
    renderVersionPins();
    renderOutputs();
  });

  $('fok666-registry-select').addEventListener('change', (e) => {
    state.fok666Registry = e.target.value;
    renderOutputs();
  });

  $('infra-scale-to-zero-checkbox').addEventListener('change', (e) => {
    state.infra.scaleToZero = e.target.checked;
    renderOutputs();
  });

  $('k8s-namespace-input').addEventListener('input', (e) => {
    state.infra.k8s.namespace = e.target.value;
    renderOutputs();
  });

  $('k8s-mode-select').addEventListener('change', (e) => {
    state.infra.k8s.containerMode = e.target.value;
    $('k8s-mode-note').textContent = K8S_CONTAINER_MODES[state.infra.k8s.containerMode].note;
    const k8sBpBtn = $('k8s-mode-bp-btn');
    if (k8sBpBtn) k8sBpBtn.dataset.bpId = state.infra.k8s.containerMode;
    renderOutputs();
  });

  $('k8s-max-replicas-input').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    if (val >= 1 && val <= 200) {
      state.infra.k8s.maxReplicas = val;
      renderOutputs();
    }
  });

  $('infra-private-checkbox').addEventListener('change', (e) => {
    state.infra.privateNetwork = e.target.checked;
    renderOutputs();
  });

  $('infra-cache-checkbox').addEventListener('change', (e) => {
    state.infra.distributedCache = e.target.checked;
    renderOutputs();
  });

  $('infra-logging-checkbox').addEventListener('change', (e) => {
    state.infra.centralizedLogging = e.target.checked;
    renderOutputs();
  });

  $('infra-monitoring-checkbox').addEventListener('change', (e) => {
    state.infra.runnerMonitoring = e.target.checked;
    renderOutputs();
  });

  $('copy-tfvars-btn').addEventListener('click', () => {
    const filename = $('tf-file-pill').textContent.split('/').pop();
    copyText($('tfvars-output').textContent, `${filename} copied!`);
  });

  $('download-tfvars-btn').addEventListener('click', () => {
    const filename = $('tf-file-pill').textContent.split('/').pop();
    downloadFile(filename, $('tfvars-output').textContent);
    showToast(`Downloaded ${filename}`);
  });

  $('copy-ci-btn').addEventListener('click', () => {
    copyText($('ci-output').textContent, 'CI pipeline copied!');
  });

  $('download-ci-btn').addEventListener('click', () => {
    const ci = generateCiPipeline(state);
    const basename = ci.filename.split('/').pop();
    downloadFile(basename, ci.content);
    showToast(`Downloaded ${basename}`);
  });

  $('copy-blueprint-btn').addEventListener('click', () => {
    copyText($('blueprint-output').textContent, 'stack-spec.json copied!');
  });

  $('download-blueprint-btn').addEventListener('click', () => {
    downloadFile('stack-spec.json', $('blueprint-output').textContent, 'application/json;charset=utf-8');
    showToast('Downloaded stack-spec.json');
  });

  $('download-bundle-btn').addEventListener('click', () => {
    const cfg = normalizeConfig(state);
    const report = validateConfig(cfg);
    const files = generateStackBundleFiles(cfg, report);
    const zipBytes = createZip(files);
    const zipName = `selfhosted-devops-${cfg.runner}-${cfg.infra.deploymentTarget}.zip`;
    downloadFile(zipName, zipBytes, 'application/zip');
    showToast(`Downloaded ${zipName} (${files.length} files)`);
  });

  // Import Spec button
  $('import-spec-btn').addEventListener('click', () => {
    $('import-spec-input').value = '';
    $('import-spec-input').click();
  });

  $('import-spec-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseStackSpec(text);
      state.runner = imported.runner;
      state.imageSource = imported.imageSource;
      state.fok666Profile = imported.fok666Profile;
      state.fok666Registry = imported.fok666Registry;
      state.baseImage = imported.baseImage;
      state.platforms = [...imported.platforms];
      state.components = [...imported.components];
      state.activePreset = detectPreset(state.components);
      state.imageTag = imported.imageTag;
      state.ephemeral = imported.ephemeral;
      state.nonRoot = imported.nonRoot;
      state.pinVersions = imported.pinVersions;
      state.versionOverrides = { ...imported.versionOverrides };
      state.extraAptPackages = imported.extraAptPackages.join(' ');
      state.infra = {
        ...imported.infra,
        k8s: { ...imported.infra.k8s }
      };

      $('image-tag-input').value = state.imageTag;
      $('extra-apt-input').value = state.extraAptPackages;
      $('non-root-checkbox').checked = state.nonRoot;
      $('ephemeral-checkbox').checked = state.ephemeral;
      $('pin-versions-checkbox').checked = state.pinVersions;
      $('project-name-input').value = state.infra.projectName;
      $('infra-scale-to-zero-checkbox').checked = state.infra.scaleToZero;
      $('infra-spot-checkbox').checked = state.infra.useSpot;
      $('infra-private-checkbox').checked = state.infra.privateNetwork;
      $('infra-cache-checkbox').checked = state.infra.distributedCache;
      $('infra-logging-checkbox').checked = state.infra.centralizedLogging;
      $('infra-monitoring-checkbox').checked = state.infra.runnerMonitoring;

      renderRunners();
      renderImageSources();
      renderPresets();
      renderPlatformsAndBase();
      renderComponents();
      renderVersionPins();
      renderInfraControls();
      renderOutputs();
      window.history.replaceState(null, '', buildShareUrl());
      showToast(`Imported ${file.name} (${state.runner} -> ${state.infra.deploymentTarget})`);
    } catch (err) {
      showToast(`Import failed: ${err.message}`);
    }
  });

  // Share button
  $('share-btn').addEventListener('click', () => {
    const shareUrl = buildShareUrl();
    window.history.replaceState(null, '', shareUrl);
    copyText(shareUrl, 'Shareable recipe link copied!');
  });

  // Tabs (click + WAI-ARIA arrow/Home/End keyboard navigation)
  const tabs = Array.from(document.querySelectorAll('.tab'));
  const activateTab = (tabBtn, moveFocus = false) => {
    const target = tabBtn.dataset.tab;
    tabs.forEach((t) => {
      const active = t === tabBtn;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', String(active));
      t.setAttribute('tabindex', active ? '0' : '-1');
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${target}`);
    });
    if (moveFocus) tabBtn.focus();
  };
  tabs.forEach((tabBtn, idx) => {
    tabBtn.addEventListener('click', () => activateTab(tabBtn));
    tabBtn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        activateTab(tabs[(idx + 1) % tabs.length], true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        activateTab(tabs[(idx - 1 + tabs.length) % tabs.length], true);
      } else if (e.key === 'Home') {
        e.preventDefault();
        activateTab(tabs[0], true);
      } else if (e.key === 'End') {
        e.preventDefault();
        activateTab(tabs[tabs.length - 1], true);
      }
    });
  });

  // Copy & download buttons
  $('copy-dockerfile-btn').addEventListener('click', () => {
    copyText($('dockerfile-output').textContent, 'Dockerfile copied!');
  });

  $('download-dockerfile-btn').addEventListener('click', () => {
    downloadFile('Dockerfile', $('dockerfile-output').textContent);
    showToast('Downloaded Dockerfile');
  });

  // Architecture Diagram actions
  let lastDiagramTrigger = null;
  const toggleDiagramTheme = () => {
    state.diagramTheme = state.diagramTheme === 'light' ? 'dark' : 'light';
    renderOutputs();
  };
  const openDiagramModal = () => {
    lastDiagramTrigger = document.activeElement;
    const modal = $('diagram-modal');
    const modalBody = $('diagram-modal-body');
    renderDiagramImage(
      modalBody,
      renderOutputs._lastDiagramUrl || '',
      renderOutputs._lastDiagramAlt || 'Self-Hosted DevOps Environment Architecture'
    );
    modal.classList.remove('hidden');
    $('diagram-modal-close-btn').focus();
  };
  const closeDiagramModal = () => {
    $('diagram-modal').classList.add('hidden');
    if (lastDiagramTrigger && typeof lastDiagramTrigger.focus === 'function') {
      lastDiagramTrigger.focus();
      lastDiagramTrigger = null;
    }
  };

  $('diagram-theme-btn').addEventListener('click', toggleDiagramTheme);
  $('diagram-modal-theme-btn').addEventListener('click', toggleDiagramTheme);
  $('diagram-expand-btn').addEventListener('click', openDiagramModal);
  $('architecture-diagram-container').addEventListener('click', openDiagramModal);
  $('architecture-diagram-container').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openDiagramModal();
    }
  });
  $('diagram-modal-close-btn').addEventListener('click', closeDiagramModal);
  $('diagram-modal').addEventListener('click', (e) => {
    if (e.target === $('diagram-modal')) closeDiagramModal();
  });
  document.addEventListener('keydown', (e) => {
    const modal = $('diagram-modal');
    if (modal.classList.contains('hidden')) return;
    if (e.key === 'Escape') {
      closeDiagramModal();
    } else if (e.key === 'Tab') {
      const focusable = Array.from(modal.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"])'))
        .filter((el) => !el.disabled);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
  $('copy-diagram-btn').addEventListener('click', () => {
    copyText(renderOutputs._lastDiagramSvg || '', 'Architecture SVG copied!');
  });
  const downloadDiagram = () => {
    downloadFile('environment-architecture.svg', renderOutputs._lastDiagramSvg || '', 'image/svg+xml;charset=utf-8');
    showToast('Downloaded environment-architecture.svg');
  };
  $('download-diagram-btn').addEventListener('click', downloadDiagram);
  $('diagram-modal-download-btn').addEventListener('click', downloadDiagram);

  document.querySelectorAll('[data-copy-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = $(btn.dataset.copyTarget);
      if (target) copyText(target.textContent, 'Command copied!');
    });
  });
}

function syncStickyTopOffset() {
  const topbar = document.querySelector('.topbar');
  if (!topbar) return;
  const h = Math.ceil(topbar.getBoundingClientRect().height);
  document.documentElement.style.setProperty('--sticky-top', `${h + 12}px`);
}

function init() {
  loadStateFromUrl();
  $('image-tag-input').value = state.imageTag;
  $('extra-apt-input').value = state.extraAptPackages;
  $('non-root-checkbox').checked = state.nonRoot;
  $('ephemeral-checkbox').checked = state.ephemeral;
  $('pin-versions-checkbox').checked = state.pinVersions;
  $('project-name-input').value = state.infra.projectName;
  $('infra-scale-to-zero-checkbox').checked = state.infra.scaleToZero;
  $('infra-spot-checkbox').checked = state.infra.useSpot;
  $('infra-private-checkbox').checked = state.infra.privateNetwork;
  $('infra-cache-checkbox').checked = state.infra.distributedCache;
  $('infra-logging-checkbox').checked = state.infra.centralizedLogging;
  $('infra-monitoring-checkbox').checked = state.infra.runnerMonitoring;

  renderRunners();
  renderImageSources();
  renderPresets();
  renderPlatformsAndBase();
  renderComponents();
  renderVersionPins();
  renderInfraControls();
  renderOutputs();
  bindEvents();
  initTooltips();
  syncStickyTopOffset();
  window.addEventListener('resize', syncStickyTopOffset, { passive: true });
}

init();
