import {
  BASE_IMAGES,
  COMPONENT_CATEGORIES,
  COMPONENTS,
  PLATFORMS,
  PRESETS,
  RUNNERS
} from './catalog.js';
import {
  estimateSizeMb,
  generateCommands,
  generateDockerfile,
  normalizeConfig,
  resolveComponents
} from './generator.js';

const state = {
  runner: 'github-runner',
  baseImage: 'ubuntu:24.04',
  platforms: ['linux/amd64'],
  components: [...PRESETS.iac.components],
  imageTag: 'custom-iac',
  ephemeral: false,
  nonRoot: true,
  extraAptPackages: '',
  searchQuery: '',
  activePreset: 'iac'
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
  if (params.has('apt')) {
    state.extraAptPackages = params.get('apt');
  }
}

function buildShareUrl() {
  const cfg = normalizeConfig(state);
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('runner', cfg.runner);
  url.searchParams.set('base', cfg.baseImage);
  url.searchParams.set('platforms', cfg.platforms.join(','));
  url.searchParams.set('components', cfg.components.join(','));
  url.searchParams.set('tag', cfg.imageTag);
  if (cfg.ephemeral) url.searchParams.set('ephemeral', '1');
  if (!cfg.nonRoot) url.searchParams.set('nonRoot', '0');
  if (cfg.extraAptPackages.length) url.searchParams.set('apt', cfg.extraAptPackages.join(' '));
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

function renderRunners() {
  const container = $('runner-grid');
  container.innerHTML = '';
  for (const runner of Object.values(RUNNERS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `runner-option${state.runner === runner.id ? ' selected' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(state.runner === runner.id));
    btn.innerHTML = `
      <span class="runner-badge">${runner.badge}</span>
      <span class="runner-title">${runner.name}</span>
      <span class="runner-desc">${runner.description}</span>
    `;
    btn.addEventListener('click', () => {
      state.runner = runner.id;
      renderRunners();
      renderOutputs();
    });
    container.appendChild(btn);
  }
}

function renderPresets() {
  const container = $('preset-row');
  container.innerHTML = '';
  for (const preset of Object.values(PRESETS)) {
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
      renderOutputs();
    });
    container.appendChild(btn);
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
      <span>
        <strong>${platform.label}</strong>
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
      label.innerHTML = `
        <input type="checkbox" ${checked ? 'checked' : ''} />
        <div class="component-meta">
          <div class="component-top">
            <span class="component-name">${comp.name}</span>
            <span class="size-pill">+${comp.sizeMb} MB</span>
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

function renderOutputs() {
  const cfg = normalizeConfig(state);
  const runnerMeta = RUNNERS[cfg.runner];
  const dockerfile = generateDockerfile(cfg);
  const commands = generateCommands(cfg);
  const sizeMb = estimateSizeMb(cfg);

  // Stats bar
  $('stat-runner').textContent = runnerMeta.shortName;
  $('stat-platforms').textContent = cfg.platforms.join(', ');
  $('stat-components').textContent = String(cfg.components.length);
  $('stat-size').textContent = formatSize(sizeMb);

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

  // Tab 1: Dockerfile
  $('dockerfile-output').textContent = dockerfile;

  // Tab 2: Build & Run
  $('build-cmd-output').textContent = commands.buildCmd;
  $('run-cmd-output').textContent = commands.runCmd;
  $('tf-snippet-output').textContent = commands.tfSnippet;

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
}

async function copyText(text, label = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    showToast('Clipboard blocked by browser — select and copy manually.');
  }
}

function downloadFile(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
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
    renderOutputs();
  });

  // Search filter
  $('component-search').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderComponents();
  });

  // Clear all components
  $('clear-components-btn').addEventListener('click', () => {
    state.components = [];
    state.activePreset = 'minimal';
    state.imageTag = 'custom-minimal';
    $('image-tag-input').value = state.imageTag;
    renderPresets();
    renderComponents();
    renderOutputs();
  });

  // Tag, extra apt, security toggles
  $('image-tag-input').addEventListener('input', (e) => {
    state.imageTag = e.target.value;
    renderOutputs();
  });

  $('extra-apt-input').addEventListener('input', (e) => {
    state.extraAptPackages = e.target.value;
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

  // Share button
  $('share-btn').addEventListener('click', () => {
    const shareUrl = buildShareUrl();
    window.history.replaceState(null, '', shareUrl);
    copyText(shareUrl, 'Shareable recipe link copied!');
  });

  // Tabs
  document.querySelectorAll('.tab').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const target = tabBtn.dataset.tab;
      document.querySelectorAll('.tab').forEach((t) => {
        t.classList.toggle('active', t === tabBtn);
        t.setAttribute('aria-selected', String(t === tabBtn));
      });
      document.querySelectorAll('.tab-panel').forEach((panel) => {
        panel.classList.toggle('active', panel.id === `tab-${target}`);
      });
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

  document.querySelectorAll('[data-copy-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = $(btn.dataset.copyTarget);
      if (target) copyText(target.textContent, 'Command copied!');
    });
  });
}

function init() {
  loadStateFromUrl();
  $('image-tag-input').value = state.imageTag;
  $('extra-apt-input').value = state.extraAptPackages;
  $('non-root-checkbox').checked = state.nonRoot;
  $('ephemeral-checkbox').checked = state.ephemeral;

  renderRunners();
  renderPresets();
  renderPlatformsAndBase();
  renderComponents();
  renderOutputs();
  bindEvents();
}

init();
