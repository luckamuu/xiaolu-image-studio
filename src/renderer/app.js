(() => {
  'use strict';

  const api = window.huijing;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const icon = (name, cls = '') => `<svg class="icon${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const escapeHTML = (value = '') => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const deepClone = value => JSON.parse(JSON.stringify(value));
  const pad2 = seq => String(seq).padStart(2, '0');

  const PROVIDER = {
    gemini: {
      label: 'Google Gemini', short: 'Gemini', sub: 'Gemini 接口',
      baseUrl: 'https://generativelanguage.googleapis.com', providerText: 'Google · 官方接口'
    },
    openai: {
      label: 'OpenAI', short: 'OpenAI', sub: 'OpenAI 兼容接口',
      baseUrl: 'https://api.openai.com/v1', providerText: 'OpenAI · 官方接口'
    },
    anthropic: {
      label: 'Anthropic Claude', short: 'Claude', sub: 'Messages API',
      baseUrl: 'https://api.anthropic.com', providerText: 'Claude · 官方接口'
    }
  };

  // Display labels for the preset inferred by the backend from protocol + Base URL.
  // The settings modal no longer shows provider chips: users enter Base URL directly.
  const PRESETS = {
    openai: { label: 'OpenAI', protocol: 'openai', baseUrl: 'https://api.openai.com/v1' },
    gemini: { label: 'Gemini', protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com' },
    deepseek: { label: 'DeepSeek', protocol: 'openai', baseUrl: 'https://api.deepseek.com' },
    anthropic: { label: 'Claude', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com' },
    proxy: { label: '中转站', protocol: 'openai', baseUrl: '' }
  };
  const ROLE_PROTOCOLS = {
    image: [{ value: 'openai', label: 'OpenAI 兼容' }, { value: 'gemini', label: 'Gemini' }],
    prompt: [{ value: 'openai', label: 'OpenAI 兼容' }, { value: 'anthropic', label: 'Claude / Anthropic' }, { value: 'gemini', label: 'Gemini' }]
  };

  const QUALITY_LABEL = {
    auto: '自动', low: '低', medium: '中', high: '高', xhigh: '极高', max: '最高',
    standard: '标准', hd: '高清'
  };

  const DEFAULT_CAPS = {
    kind: 'image', supportsEdit: true, ratios: ['1:1', '3:2', '2:3', '4:3', '16:9', '9:16'],
    resolutions: ['1K', '2K', '4K'], qualities: [], formats: [], seed: true, maxCount: 4
  };

  const state = {
    app: null,
    providerPresets: [],
    agentPrompts: [],
    profiles: [],
    mainProfileId: null,
    assistantProfileId: null,
    records: [],
    groups: [],
    view: 'create',
    galleryGroupId: 'all',
    gallerySearch: '',
    gallerySelected: [],
    activeId: null,
    promptDraft: '',
    sources: [],
    compare: false,
    params: { ratio: '3:2', resolution: '2K', count: 1, quality: null, format: null, seed: '', customRatio: false, customRatioW: 4, customRatioH: 5 },
    advancedKey: '',
    generating: false,
    elapsedTimer: null,
    generationStartedAt: 0,
    progress: { done: 0, total: 1 },
    refining: false,
    refineUndo: null,
    promptLab: null,
    update: null,
    autoCheckUpdates: true,
    modalOpen: false,
    modal: null,
    aboutOpen: false
  };

  let toastTimer = null;
  let galleryDialogActive = null;

  /* ============================================================
     Small helpers
     ============================================================ */
  function showToast(text) {
    const toast = $('#toast');
    $('#toastText').textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    const duration = Math.min(6200, 3400 + String(text || '').length * 28);
    toastTimer = setTimeout(() => toast.classList.remove('show'), duration);
  }

  function providerGlyph(protocol) {
    if (protocol === 'gemini') return icon('gemini');
    if (protocol === 'openai') return icon('openai');
    return 'A';
  }

  function mainProfile() {
    return state.profiles.find(profile => profile.id === state.mainProfileId) || null;
  }

  function mainModel() {
    const profile = mainProfile();
    if (!profile || !profile.selectedModel) return null;
    return profile.models.find(model => model.id === profile.selectedModel && model.kind === 'image') || null;
  }

  function recordById(id) {
    return state.records.find(record => record.id === id) || null;
  }

  function activeRecord() {
    return state.activeId ? recordById(state.activeId) : null;
  }

  function effectiveCaps() {
    const model = mainModel();
    return model && model.capabilities ? model.capabilities : DEFAULT_CAPS;
  }

  function isEditingResult() {
    return state.sources.some(source => source.kind === 'record');
  }

  function isBusy() {
    return state.generating || state.refining;
  }

  function assetUrl(file) {
    return api.assetUrl(file || '');
  }

  function providerIsOfficial(profile) {
    try {
      const host = new URL(profile.baseUrl).hostname.toLowerCase();
      if (profile.protocol === 'gemini') return host === 'generativelanguage.googleapis.com';
      if (profile.protocol === 'openai') return host === 'api.openai.com';
      if (profile.protocol === 'anthropic') return host === 'api.anthropic.com';
    } catch { /* noop */ }
    return false;
  }

  function profileShortName(profile) {
    if (!profile) return '模型';
    if (profile.preset === 'proxy' || !profile.preset || !PRESETS[profile.preset]) return '自定义接口';
    return PRESETS[profile.preset].label;
  }

  function qualityLabel(value) {
    return QUALITY_LABEL[value] || value || '';
  }

  function isRatioText(value) {
    return /^([1-9]\d{0,2}):([1-9]\d{0,2})$/.test(String(value || ''));
  }

  function normalizeCustomRatio(w, h) {
    const width = Number(w);
    const height = Number(h);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 999 || height > 999) return null;
    return `${width}:${height}`;
  }

  function formatDuration(ms) {
    const seconds = Math.max(0, Number(ms) || 0) / 1000;
    return seconds < 1 ? '<1 s' : seconds.toFixed(1) + ' s';
  }

  function assetThumb(item) {
    if (!item) return '';
    return assetUrl(item.thumbFile || item.file);
  }

  const CN_NUMERALS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  const MAX_SOURCES = 8;

  function sourceLabel(index) {
    const numeral = CN_NUMERALS[index + 1] || String(index + 1);
    return `参考图${numeral}`;
  }

  function recordSources(record) {
    if (!record) return [];
    if (Array.isArray(record.sources) && record.sources.length) return record.sources.filter(Boolean);
    return record.source ? [record.source] : [];
  }

  /* ============================================================
     Backend state -> UI state
     ============================================================ */
  function applyBackendState(data, options = {}) {
    if (!data) return;
    if (data.app) state.app = data.app;
    if (Array.isArray(data.profiles)) state.profiles = data.profiles;
    if (Object.prototype.hasOwnProperty.call(data, 'mainProfileId')) state.mainProfileId = data.mainProfileId;
    if (Object.prototype.hasOwnProperty.call(data, 'assistantProfileId')) state.assistantProfileId = data.assistantProfileId;
    if (Object.prototype.hasOwnProperty.call(data, 'autoCheckUpdates')) state.autoCheckUpdates = data.autoCheckUpdates !== false;
    if (Array.isArray(data.records)) state.records = data.records.slice().sort((a, b) => Number(a.seq) - Number(b.seq));
    if (Array.isArray(data.groups)) state.groups = data.groups;
    if (state.galleryGroupId !== 'all' && state.galleryGroupId !== 'unassigned'
      && !state.groups.some(group => group.id === state.galleryGroupId)) {
      state.galleryGroupId = 'all';
    }
    if (state.gallerySelected.length) {
      const existing = new Set(state.records.map(record => record.id));
      state.gallerySelected = state.gallerySelected.filter(id => existing.has(id));
    }

    const previousActive = state.activeId;
    if (options.selectRecordId && state.records.some(record => record.id === options.selectRecordId)) {
      state.activeId = options.selectRecordId;
    } else if (!state.activeId || !recordById(state.activeId)) {
      state.activeId = state.records.length ? state.records[state.records.length - 1].id : null;
    }

    if (options.resetPrompt || options.selectRecordId) {
      const record = activeRecord();
      state.promptDraft = record ? record.prompt : '';
      state.compare = false;
      state.refineUndo = null;
    }
    if (!state.activeId) state.compare = false;
    if (previousActive && state.activeId !== previousActive && !options.selectRecordId) {
      const next = activeRecord();
      state.promptDraft = next ? next.prompt : '';
      state.compare = false;
      state.refineUndo = null;
    }

    // Every record used as a reference must still exist in the library.
    if (state.sources.length) {
      state.sources = state.sources.filter(source => source.kind !== 'record' || recordById(source.recordId));
    }
    if (!state.sources.length) state.compare = false;
  }

  /* ============================================================
     Rendering: main workspace
     ============================================================ */
  function renderMainProfile() {
    const profile = mainProfile();
    const model = mainModel();
    const busy = isBusy();

    if (profile) {
      const meta = PROVIDER[profile.protocol];
      $('#providerText').textContent = profile.preset === 'proxy' || !providerIsOfficial(profile) ? '自定义兼容接口' : meta.providerText;
      const mark = $('#providerMark');
      mark.className = 'provider-mark ' + profile.protocol;
      mark.innerHTML = providerGlyph(profile.protocol);
      $('#footerPrivate').textContent = `仅发送至 ${profile.name}`;
    } else {
      $('#providerText').textContent = '选择一个图片模型';
      $('#footerPrivate').textContent = '仅发送至所选模型';
    }

    const card = $('#modelCard');
    card.classList.toggle('is-empty', !model);
    card.title = model ? '切换当前模型' : '点击打开「模型设置」';
    const select = $('#modelSelect');

    if (profile && model) {
      $('#modelName').textContent = model.id;
      $('#modelCaps').innerHTML = model.caps.map(cap => `<span>${escapeHTML(cap)}</span>`).join('');
      select.innerHTML = profile.models.filter(item => item.kind === 'image').map(item =>
        `<option value="${escapeHTML(item.id)}" ${item.id === model.id ? 'selected' : ''}>${escapeHTML(item.id)}</option>`
      ).join('');
      select.disabled = busy;
    } else {
      $('#modelName').textContent = profile && profile.hasKey ? '尚未加载模型' : '尚未配置模型';
      $('#modelCaps').innerHTML = `<span>${profile && profile.hasKey ? '点击打开「模型设置」加载模型' : '先在「模型设置」中填写 Key 并加载模型'}</span>`;
      select.innerHTML = '<option value="">尚未加载模型</option>';
      select.disabled = true;
    }

    const dot = $('#apiStatusDot');
    let statusText = '未配置模型';
    let dotState = 'is-muted';
    if (profile && profile.hasKey) {
      if (model) { statusText = `${profileShortName(profile)} · 已配置`; dotState = ''; }
      else { statusText = `${profileShortName(profile)} · 待加载模型`; dotState = 'is-warn'; }
    }
    $('#apiStatusText').textContent = statusText;
    dot.className = 'status-dot ' + dotState;
  }

  function syncParamsToModel() {
    const caps = effectiveCaps();
    const p = state.params;
    if (p.customRatio) {
      if (!isRatioText(p.ratio)) {
        p.ratio = normalizeCustomRatio(p.customRatioW, p.customRatioH)
          || (caps.ratios.includes('3:2') ? '3:2' : (caps.ratios.includes('1:1') ? '1:1' : caps.ratios[0]));
      }
    } else if (!caps.ratios.includes(p.ratio)) {
      p.ratio = caps.ratios.includes('3:2') ? '3:2' : (caps.ratios.includes('1:1') ? '1:1' : caps.ratios[0]);
    }
    if (caps.resolutions.length) {
      if (!caps.resolutions.includes(p.resolution)) {
        p.resolution = caps.resolutions.includes('2K') ? '2K' : caps.resolutions[caps.resolutions.length - 1];
      }
    } else {
      p.resolution = null;
    }
    const qualityValues = caps.qualities.map(item => item.value);
    if (qualityValues.length) {
      if (!qualityValues.includes(p.quality)) p.quality = qualityValues.includes('auto') ? 'auto' : qualityValues[0];
    } else p.quality = null;
    const formatValues = caps.formats.map(item => item.value);
    if (formatValues.length) {
      if (!formatValues.includes(p.format)) p.format = formatValues.includes('png') ? 'png' : formatValues[0];
    } else p.format = null;
    if (!caps.seed) p.seed = '';
    else p.seed = String(p.seed == null ? '' : p.seed).replace(/\D/g, '').slice(0, 10);
    p.count = Math.min(Math.max(1, Math.round(Number(p.count) || 1)), Math.max(1, caps.maxCount || 4));
  }

  function updatePromptCount() {
    $('#promptCount').textContent = `${$('#promptInput').value.length} / 1000`;
  }

  function updateRefineUndoUI() {
    const button = $('#undoEnhanceBtn');
    if (!button) return;
    const current = $('#promptInput') ? $('#promptInput').value : '';
    const available = !!(state.refineUndo && state.refineUndo.after === current);
    button.hidden = !available;
    button.disabled = isBusy() || !!state.promptLab;
  }

  function applyArtRatio(width, height) {
    const frame = $('#artFrame');
    if (!frame) return;
    if (!width || !height) {
      frame.style.removeProperty('--art-ratio');
      frame.style.removeProperty('--art-ratio-num');
      return;
    }
    frame.style.setProperty('--art-ratio', `${width} / ${height}`);
    frame.style.setProperty('--art-ratio-num', (width / height).toFixed(5));
  }

  function renderSource() {
    const model = mainModel();
    const list = $('#sourceList');
    const card = $('#sourceCard');
    const note = $('#sourceNote');
    const sources = state.sources;
    const editWarning = !!(sources.length && model && !model.capabilities.supportsEdit);

    $('#resetSourceBtn').hidden = !sources.length;
    $('#addSourceBtn').hidden = !sources.length;
    $('#sourceCount').textContent = sources.length ? `${sources.length} 张` : '';

    if (!sources.length) {
      list.hidden = true;
      list.innerHTML = '';
      card.hidden = false;
      card.className = 'source-card is-empty';
      const thumb = $('#sourceThumb');
      thumb.className = 'source-thumb is-empty';
      thumb.innerHTML = icon('image');
      $('#sourceName').textContent = '不选择参考图';
      $('#sourceTag').textContent = '可选 · 支持多张';
      $('#changeSourceText').textContent = '添加图片';
      note.classList.remove('is-result');
      note.classList.remove('is-warning');
      $('#sourceNoteText').textContent = '可添加多张参考图；提示词里可写「参考图一」「参考图二」，按列表顺序对应。';
      return;
    }

    list.hidden = false;
    card.hidden = true;
    list.innerHTML = sources.map((source, index) => {
      let displayName;
      let displayTag;
      let thumbUrl;
      if (source.kind === 'record') {
        const record = recordById(source.recordId);
        displayName = record ? `${recordVersionTag(record)} · ${record.title}` : '生成结果';
        displayTag = '生成结果';
        thumbUrl = record ? assetThumb(record) : '';
      } else {
        displayName = source.name || '参考图';
        displayTag = '本地图片';
        thumbUrl = assetThumb(source);
      }
      return `<div class="source-item${source.kind === 'record' ? ' is-result' : ''}" data-source-index="${index}">
        <span class="source-item-index">${escapeHTML(sourceLabel(index))}</span>
        <span class="source-item-thumb"><img src="${escapeHTML(thumbUrl)}" alt="${escapeHTML(sourceLabel(index))}缩略图" draggable="false"></span>
        <span class="source-item-copy"><span class="source-item-name">${escapeHTML(displayName)}</span><span class="source-item-tag">${escapeHTML(displayTag)}</span></span>
        <span class="source-item-actions">
          <button class="source-icon-btn" type="button" data-source-action="up" aria-label="上移${escapeHTML(sourceLabel(index))}" title="上移" ${index === 0 ? 'disabled' : ''}>↑</button>
          <button class="source-icon-btn" type="button" data-source-action="down" aria-label="下移${escapeHTML(sourceLabel(index))}" title="下移" ${index === sources.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="source-icon-btn" type="button" data-source-action="remove" aria-label="移除${escapeHTML(sourceLabel(index))}" title="移除">×</button>
        </span>
      </div>`;
    }).join('');

    const hasRecord = sources.some(source => source.kind === 'record');
    note.classList.toggle('is-result', hasRecord);
    note.classList.toggle('is-warning', editWarning);
    if (editWarning) {
      $('#sourceNoteText').textContent = `当前模型「${model.id}」仅支持文生图，无法使用参考图；请清除参考图或换用支持改图的模型。`;
    } else {
      $('#sourceNoteText').textContent = `已选择 ${sources.length} 张参考图；提示词里可写「参考图一」「参考图二」，按列表顺序对应，可用 ↑ ↓ 调整顺序。`;
    }
  }

  function advancedSignature(caps) {
    return JSON.stringify({ q: caps.qualities, f: caps.formats, seed: caps.seed });
  }

  function ensureAdvancedFields(caps) {
    const signature = advancedSignature(caps);
    if (state.advancedKey === signature) return;
    state.advancedKey = signature;
    let html = '';
    if (caps.qualities.length) {
      html += `<label>画质<select data-adv="quality" aria-label="画质">${caps.qualities.map(item => `<option value="${escapeHTML(item.value)}">${escapeHTML(item.label)}</option>`).join('')}</select></label>`;
    }
    if (caps.formats.length) {
      html += `<label>输出格式<select data-adv="format" aria-label="输出格式">${caps.formats.map(item => `<option value="${escapeHTML(item.value)}">${escapeHTML(item.label)}</option>`).join('')}</select></label>`;
    }
    if (caps.seed) {
      html += '<label>种子<input data-adv="seed" type="text" inputmode="numeric" maxlength="10" placeholder="随机" aria-label="随机种子" aria-describedby="seedHint"></label>';
    }
    const fields = $('#advancedFields');
    fields.innerHTML = html;
    const count = (caps.qualities.length ? 1 : 0) + (caps.formats.length ? 1 : 0) + (caps.seed ? 1 : 0);
    $('#advancedPanel').style.gridTemplateColumns = count ? `repeat(${count}, minmax(0, 1fr))` : '1fr';
  }

  function updateAdvancedSummary(caps) {
    const parts = [];
    if (caps.qualities.length) parts.push(`画质 ${qualityLabel(state.params.quality)}`);
    if (caps.formats.length) parts.push(String(state.params.format || '').toUpperCase());
    if (caps.seed) parts.push(state.params.seed ? `种子 ${state.params.seed}` : '随机种子');
    $('#advancedSummary').textContent = parts.join(' · ');
  }

  function renderParams() {
    const caps = effectiveCaps();
    const busy = isBusy();
    $$('#ratioRow .ratio-btn').forEach(button => {
      if (button.id === 'ratioCustomBtn') {
        const active = !!state.params.customRatio;
        button.hidden = false;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
        button.disabled = busy;
        return;
      }
      const supported = caps.ratios.includes(button.dataset.ratio);
      button.hidden = !supported;
      const active = !state.params.customRatio && supported && button.dataset.ratio === state.params.ratio;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.disabled = busy;
    });
    const customRow = $('#customRatioRow');
    customRow.hidden = !state.params.customRatio;
    if (state.params.customRatio) {
      const widthInput = $('#customRatioW');
      const heightInput = $('#customRatioH');
      widthInput.value = String(state.params.customRatioW || 4);
      heightInput.value = String(state.params.customRatioH || 5);
      widthInput.disabled = busy;
      heightInput.disabled = busy;
    }
    const resolutions = caps.resolutions;
    $('#resolutionCol').hidden = resolutions.length === 0;
    $$('#resolutionSeg button').forEach(button => {
      const supported = resolutions.includes(button.dataset.resolution);
      button.hidden = !supported;
      const active = supported && button.dataset.resolution === state.params.resolution;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    $('#countVal').textContent = String(state.params.count);
    $('#countMinus').disabled = busy || state.params.count <= 1;
    $('#countPlus').disabled = busy || state.params.count >= (caps.maxCount || 4);
    $('#paramsSummary').textContent = `${state.params.ratio}${state.params.resolution ? ' · ' + state.params.resolution : ''} · ${state.params.count} 张`;

    ensureAdvancedFields(caps);
    const qualitySelect = $('#advancedFields [data-adv="quality"]');
    if (qualitySelect) qualitySelect.value = state.params.quality || '';
    const formatSelect = $('#advancedFields [data-adv="format"]');
    if (formatSelect) formatSelect.value = state.params.format || '';
    const seedInput = $('#advancedFields [data-adv="seed"]');
    if (seedInput && seedInput !== document.activeElement) seedInput.value = state.params.seed || '';
    if (seedInput) seedInput.disabled = busy;
    const seedHint = $('#seedHint');
    if (seedHint) seedHint.hidden = !caps.seed;

    const fieldCount = (caps.qualities.length ? 1 : 0) + (caps.formats.length ? 1 : 0) + (caps.seed ? 1 : 0);
    $('#advancedToggle').hidden = fieldCount === 0;
    if (fieldCount === 0) {
      $('#advancedToggle').setAttribute('aria-expanded', 'false');
      $('#advancedPanel').hidden = true;
    }
    updateAdvancedSummary(caps);
  }

  function applyCustomRatioFromInputs() {
    const p = state.params;
    const widthInput = $('#customRatioW');
    const heightInput = $('#customRatioH');
    const ratio = normalizeCustomRatio(widthInput.value, heightInput.value);
    if (!ratio) return false;
    p.customRatio = true;
    p.customRatioW = Number(widthInput.value);
    p.customRatioH = Number(heightInput.value);
    p.ratio = ratio;
    return true;
  }

  function recordMetaParts(record) {
    const params = record.params || {};
    const parts = [];
    if (params.ratio) parts.push(params.ratio);
    if (params.resolution) parts.push(params.resolution);
    if (params.quality) parts.push(`画质 ${qualityLabel(params.quality)}`);
    if (params.format) parts.push(String(params.format).toUpperCase());
    return parts;
  }

  function renderStage() {
    const record = activeRecord();
    const model = mainModel();
    const busy = isBusy();
    const sources = recordSources(record);
    const compareSource = sources[0] || null;
    const comparing = !!(state.compare && record && compareSource && compareSource.file && !state.generating);
    const artFrame = $('#artFrame');

    if (!record) {
      const artMarkup = window.HuijingArt ? window.HuijingArt.markup : null;
      artFrame.innerHTML = artMarkup ? artMarkup('v3', '示例灵感画面') : '';
      if (artMarkup) {
        const mainArt = $('#emptyArtMain'); if (mainArt) mainArt.innerHTML = artMarkup('v3', '示例画面');
        const backArt = $('#emptyArtBack'); if (backArt) backArt.innerHTML = artMarkup('v2', '示例画面');
        const sampleArt = $('#emptySample1'); if (sampleArt) sampleArt.innerHTML = artMarkup('v3', '示例画面');
      }
      applyArtRatio(0, 0);
      artFrame.setAttribute('aria-label', '示例灵感画面');
    } else {
      const file = comparing ? compareSource.file : record.file;
      applyArtRatio(0, 0);
      artFrame.innerHTML = `<img src="${escapeHTML(assetUrl(file))}" alt="${escapeHTML(comparing ? '原始参考图' : recordDisplayLabel(record))}" draggable="false">`;
      const img = artFrame.querySelector('img');
      if (img) {
        const setRatio = () => {
          if (!img.isConnected) return;
          if (img.naturalWidth && img.naturalHeight) applyArtRatio(img.naturalWidth, img.naturalHeight);
        };
        if (img.complete) setRatio();
        else img.addEventListener('load', setRatio, { once: true });
      }
      artFrame.setAttribute('aria-label', comparing ? '原始参考图' : `${record.title} · ${recordVersionTag(record)}`);
    }
    $('#artStage').classList.toggle('is-loading', state.generating);
    $('#emptyLayer').hidden = !!record || state.generating;
    const generating = !!state.generating;
    $('#stageCard').classList.toggle('is-generating', generating);
    $('#stageCard').classList.toggle('is-empty', !record && !generating);

    const chip = $('#resultChip');
    chip.classList.toggle('is-original', !!record && !comparing && !sources.length);
    chip.classList.toggle('is-compare', comparing);
    if (generating) {
      $('#resultChipText').textContent = '正在生成';
      $('#resultChipStrong').textContent = record ? '正在创作新版本' : '正在创作第一张作品';
    } else if (!record) {
      $('#resultChipText').textContent = '准备开始';
      $('#resultChipStrong').textContent = '等待第一张作品';
    } else if (comparing) {
      $('#resultChipText').textContent = '正在对比';
      $('#resultChipStrong').textContent = `原始参考图 · ${sourceDisplayLabel(compareSource)}`;
    } else {
      $('#resultChipText').textContent = '当前结果';
      $('#resultChipStrong').textContent = recordDisplayLabel(record);
    }

    const compareBtn = $('#compareBtn');
    compareBtn.innerHTML = icon('compare') + (comparing ? '退出对比' : '对比原图');
    compareBtn.setAttribute('aria-pressed', String(comparing));
    compareBtn.disabled = !record || !compareSource || !compareSource.file || busy;
    compareBtn.title = !record ? '生成结果后可以与参考图对比' : !compareSource ? '这张结果没有可对比的参考图' : comparing ? '返回当前结果' : '查看这张结果使用的第一张参考图';
    $('#downloadBtn').disabled = !record || busy;
    $('#downloadBtn').title = record ? '导出当前结果' : '生成结果后可以下载';

    const cont = $('#continueBtn');
    let contDisabled = false;
    let contTitle = '';
    if (!record) { contDisabled = true; contTitle = '生成一张结果后，可以把它继续修改'; }
    else if (busy) { contDisabled = true; contTitle = '正在处理，请稍候'; }
    else if (!model) { contDisabled = true; contTitle = '请先在「模型设置」中加载并选择图片模型'; }
    else if (!model.capabilities.supportsEdit) { contDisabled = true; contTitle = '当前模型仅支持文生图，不支持基于结果修改'; }
    else contTitle = '把这张结果设为修改来源，修改提示词后继续生成';
    cont.disabled = contDisabled;
    cont.title = contTitle;

    if (generating) {
      $('#stageTitle').textContent = record ? '正在生成新版本…' : '正在生成第一张作品…';
      const promptText = String(state.promptDraft || '').replace(/\s+/g, ' ').trim();
      $('#stageDesc').textContent = promptText || '请保持窗口打开';
      $('#stageMeta').innerHTML = '<span class="meta-pill">生成中</span>';
    } else {
      $('#stageTitle').textContent = record ? record.title : '等待你的第一张作品';
      $('#stageDesc').textContent = record ? record.prompt : '示例画面仅作展示，不会加入本地图库。';
      let meta = '';
      if (!record) {
        meta = '<span class="meta-pill">示例预览</span>';
      } else {
        meta = recordMetaParts(record).map(part => `<span class="meta-pill">${escapeHTML(part)}</span>`).join('');
        if (record.durationMs) meta += `<span class="meta-time">${icon('clock')}${escapeHTML(formatDuration(record.durationMs))}</span>`;
      }
      $('#stageMeta').innerHTML = meta;
    }
  }

  function groupName(groupId) {
    if (!groupId) return '未分组';
    const group = state.groups.find(item => item.id === groupId);
    return group ? group.name : '未分组';
  }

  function groupRecords(record) {
    if (!record || !record.groupId) return [];
    return state.records
      .filter(item => (item.groupId || null) === (record.groupId || null))
      .sort((a, b) => Number(a.seq) - Number(b.seq));
  }

  /** Display version number: v1..vN inside each group; loose (ungrouped) works keep their library seq. */
  function recordVersionNumber(record) {
    if (!record) return 1;
    if (record.groupId) {
      const index = groupRecords(record).findIndex(item => item.id === record.id);
      if (index >= 0) return index + 1;
    }
    return Number(record.seq) || 1;
  }

  function recordVersionTag(record) {
    return `v${recordVersionNumber(record)}`;
  }

  function recordDisplayLabel(record) {
    return `${recordVersionTag(record)} · ${record.title}`;
  }

  function sourceDisplayLabel(source) {
    if (source && source.kind === 'record' && source.recordId) {
      const record = recordById(source.recordId);
      if (record) return recordDisplayLabel(record);
    }
    return (source && source.name) || '参考图';
  }

  function renderVersionNav() {
    const nav = $('#versionNav');
    if (!nav) return;
    const record = activeRecord();
    if (!record) { nav.hidden = true; return; }
    const list = groupRecords(record);
    if (list.length <= 1) { nav.hidden = true; return; }
    const index = list.findIndex(item => item.id === record.id);
    nav.hidden = false;
    $('#versionPos').textContent = `${index + 1} / ${list.length}`;
    nav.title = `${groupName(record.groupId)} · 共 ${list.length} 张同组作品；用 ‹ › 切换`;
    $('#versionPrevBtn').disabled = isBusy() || index <= 0;
    $('#versionNextBtn').disabled = isBusy() || index < 0 || index >= list.length - 1;
  }

  function switchVersion(offset) {
    if (isBusy()) return;
    const record = activeRecord();
    if (!record) return;
    const list = groupRecords(record);
    const index = list.findIndex(item => item.id === record.id);
    const target = list[index + offset];
    if (target) selectRecord(target.id);
  }

  function galleryFilteredRecords() {
    let list = state.records.slice();
    if (state.galleryGroupId === 'unassigned') list = list.filter(record => !record.groupId);
    else if (state.galleryGroupId !== 'all') list = list.filter(record => record.groupId === state.galleryGroupId);
    const query = state.gallerySearch.trim().toLowerCase();
    if (query) {
      list = list.filter(record => [record.title, record.prompt, record.model, record.profileName, groupName(record.groupId)]
        .some(value => String(value || '').toLowerCase().includes(query)));
    }
    return list.sort((a, b) => Number(b.seq) - Number(a.seq));
  }

  function renderGallery() {
    const tabCount = $('#galleryTabCount');
    if (!tabCount) return;
    tabCount.textContent = String(state.records.length);
    const total = state.records.length;
    $('#galleryTotalText').textContent = `${total} 张作品 · 本地保存`;

    const groups = state.groups;
    const unassignedCount = state.records.filter(record => !record.groupId).length;
    const countFor = id => state.records.filter(record => record.groupId === id).length;
    const navItem = (key, glyph, name, count, actions) => {
      const active = state.galleryGroupId === key;
      return `<div class="gallery-nav-item${active ? ' is-active' : ''}${key === 'unassigned' ? ' is-unassigned' : ''}">
        <button class="gallery-nav-main" type="button" data-gallery-group="${escapeHTML(key)}" aria-pressed="${active}">
          <span class="gallery-nav-glyph" aria-hidden="true">${glyph}</span>
          <span class="gallery-nav-name">${escapeHTML(name)}</span>
          <span class="gallery-nav-count">${count}</span>
        </button>${actions || ''}
      </div>`;
    };
    let navHtml = navItem('all', '▦', '全部作品', total, '');
    navHtml += navItem('unassigned', '▢', '未分组', unassignedCount, '');
    navHtml += '<div class="gallery-side-label" style="padding-top:10px;">我的分组</div>';
    navHtml += groups.map(group => navItem(group.id, '▤', group.name, countFor(group.id),
      `<button class="gallery-nav-mini" type="button" data-group-action="rename" data-group-id="${escapeHTML(group.id)}" title="重命名分组" aria-label="重命名分组 ${escapeHTML(group.name)}">✎</button><button class="gallery-nav-mini is-danger" type="button" data-group-action="delete" data-group-id="${escapeHTML(group.id)}" title="删除分组" aria-label="删除分组 ${escapeHTML(group.name)}">×</button>`)).join('');
    if (!groups.length) navHtml += '<div style="padding:8px 7px;color:#a1acbf;font-size:9.5px;line-height:1.5;">还没有分组，点右上角「+ 新分组」建一个。</div>';
    $('#galleryGroupList').innerHTML = navHtml;

    const searchInput = $('#gallerySearchInput');
    if (searchInput.value !== state.gallerySearch) searchInput.value = state.gallerySearch;
    const filtered = galleryFilteredRecords();
    $('#galleryHeading').textContent = state.galleryGroupId === 'all'
      ? '全部作品' : state.galleryGroupId === 'unassigned' ? '未分组' : groupName(state.galleryGroupId);
    $('#gallerySubheading').textContent = state.gallerySearch.trim()
      ? `搜索「${state.gallerySearch.trim()}」· ${filtered.length} 个结果` : '按最近生成排序';
    $('#galleryCountPill').textContent = `${filtered.length} 张`;

    const existing = new Set(state.records.map(record => record.id));
    state.gallerySelected = state.gallerySelected.filter(id => existing.has(id));
    const grid = $('#galleryGrid');
    grid.innerHTML = filtered.map(record => {
      const selected = state.gallerySelected.includes(record.id);
      const params = record.params || {};
      const meta = [record.model, params.ratio, params.resolution, record.durationMs ? formatDuration(record.durationMs) : ''].filter(Boolean);
      const gname = record.groupId ? groupName(record.groupId) : '未分组';
      return `<article class="gallery-card${selected ? ' is-selected' : ''}" data-record-id="${escapeHTML(record.id)}" draggable="true" tabindex="0" role="button" aria-label="打开 ${escapeHTML(record.title)}">
        <div class="gallery-thumb">
          <img src="${escapeHTML(assetThumb(record))}" alt="${escapeHTML(record.title)}" loading="lazy" decoding="async" draggable="false">
          <button class="gallery-check-btn" type="button" data-gallery-select="${escapeHTML(record.id)}" aria-label="选择 ${escapeHTML(record.title)}" aria-pressed="${selected}">${icon('check')}</button>
          ${state.galleryGroupId === 'all' ? `<span class="gallery-card-group">${escapeHTML(gname)}</span>` : ''}
        </div>
        <div class="gallery-copy">
          <div class="gallery-copy-top"><span class="gallery-card-title">${escapeHTML(record.title)}</span><span class="gallery-card-seq">#${record.seq}</span></div>
          <div class="gallery-card-prompt" data-no-i18n>${escapeHTML(record.prompt || '（无提示词）')}</div>
          <div class="gallery-card-meta">${meta.map(item => `<span>${escapeHTML(item)}</span>`).join('')}</div>
        </div>
      </article>`;
    }).join('');

    $('#galleryEmpty').hidden = filtered.length > 0;
    if (!filtered.length) {
      $('#galleryEmptyText').textContent = state.gallerySearch.trim()
        ? '没有找到匹配的作品，换个关键词试试。'
        : state.galleryGroupId === 'all' ? '还没有作品，去创作第一张吧。' : '这个分组还没有作品，可以把作品拖进来。';
    }

    const selected = state.gallerySelected;
    $('#gallerySelectedCount').textContent = `已选 ${selected.length} 张`;
    $('#galleryMoveBtn').disabled = !selected.length || isBusy();
    $('#galleryDeleteSelectedBtn').disabled = !selected.length || isBusy();
    const allVisibleSelected = filtered.length > 0 && filtered.every(record => selected.includes(record.id));
    const selectAllBtn = $('#gallerySelectAllBtn');
    selectAllBtn.textContent = allVisibleSelected ? '取消全选' : '全选';
    selectAllBtn.disabled = !filtered.length || isBusy();
    $('#galleryNewGroupBtn').disabled = isBusy();
  }

  function renderView() {
    const gallery = state.view === 'gallery';
    $('#app').classList.toggle('view-gallery', gallery);
    $('#workspace').classList.toggle('view-gallery', gallery);
    $('.sidebar').hidden = gallery;
    $('#stageCard').hidden = gallery;
    $('#galleryView').hidden = !gallery;
    $('#viewTabCreate').classList.toggle('is-active', !gallery);
    $('#viewTabCreate').setAttribute('aria-selected', String(!gallery));
    $('#viewTabGallery').classList.toggle('is-active', gallery);
    $('#viewTabGallery').setAttribute('aria-selected', String(gallery));
    $('#viewSubtitle').textContent = gallery ? '作品图库' : '自由创作';
    if (gallery) renderGallery();
  }

  function setView(view) {
    if (view !== 'create' && view !== 'gallery') return;
    if (state.view === view) {
      if (view === 'gallery') renderGallery();
      return;
    }
    if (isBusy()) { showToast('正在处理，请稍候再切换。'); return; }
    state.view = view;
    state.gallerySelected = [];
    renderView();
  }

  function toggleGallerySelection(id) {
    if (isBusy()) return;
    const index = state.gallerySelected.indexOf(id);
    if (index >= 0) state.gallerySelected.splice(index, 1);
    else state.gallerySelected.push(id);
    renderGallery();
  }

  function selectAllGalleryVisible() {
    if (isBusy()) return;
    const visible = galleryFilteredRecords().map(record => record.id);
    const allSelected = visible.length > 0 && visible.every(id => state.gallerySelected.includes(id));
    state.gallerySelected = allSelected ? [] : visible;
    renderGallery();
  }

  function openRecordFromGallery(id) {
    if (isBusy()) return;
    if (!recordById(id)) return;
    state.view = 'create';
    state.gallerySelected = [];
    selectRecord(id);
    renderView();
  }

  function applyLibraryChange(data) {
    const previousActive = state.activeId;
    applyBackendState(data);
    if (state.activeId !== previousActive) {
      const record = activeRecord();
      state.promptDraft = record ? record.prompt : '';
      state.compare = false;
      state.refineUndo = null;
    }
    renderAll();
    renderView();
  }

  function hideGalleryDialog(result = null) {
    const layer = $('#galleryDialog');
    const active = galleryDialogActive;
    galleryDialogActive = null;
    if (layer) {
      layer.classList.remove('open');
      layer.setAttribute('aria-hidden', 'true');
      if (document.activeElement && layer.contains(document.activeElement)) document.activeElement.blur();
    }
    if (active) active.resolve(result);
  }

  function openGalleryDialog({ title, body, confirmLabel = '确定', danger = false, ask }) {
    if (galleryDialogActive) hideGalleryDialog(null);
    return new Promise(resolve => {
      galleryDialogActive = { resolve, ask };
      $('#gdTitle').textContent = title;
      $('#gdBody').innerHTML = body;
      const error = $('#gdError');
      error.hidden = true;
      error.textContent = '';
      const confirm = $('#gdConfirmBtn');
      confirm.textContent = confirmLabel;
      confirm.classList.toggle('is-danger', !!danger);
      const layer = $('#galleryDialog');
      layer.classList.add('open');
      layer.setAttribute('aria-hidden', 'false');
      setTimeout(() => {
        if (!galleryDialogActive) return;
        const input = $('#gdBody input.gd-input, #gdBody input[type="text"]');
        if (input) { input.focus(); input.select(); return; }
        const radio = $('#gdBody input[type="radio"]');
        if (radio) { radio.focus(); return; }
        confirm.focus();
      }, 50);
    });
  }

  function submitGalleryDialog() {
    if (!galleryDialogActive) return;
    const ask = galleryDialogActive.ask;
    try {
      const result = typeof ask === 'function' ? ask() : true;
      hideGalleryDialog(result);
    } catch (error) {
      $('#gdError').textContent = (error && error.message) || '请检查输入。';
      $('#gdError').hidden = false;
    }
  }

  async function createGroupDialog() {
    if (isBusy()) return;
    const name = await openGalleryDialog({
      title: '新建分组',
      body: '<p class="gd-hint">给分组起个名字，例如“雪林人像”。之后可以把作品拖进来。</p><input class="gd-input" id="gdInput" type="text" maxlength="40" placeholder="输入分组名称" autocomplete="off">',
      confirmLabel: '创建分组',
      ask: () => {
        const value = $('#gdInput').value.trim();
        if (!value) throw new Error('请输入分组名称。');
        return value;
      }
    });
    if (name == null) return;
    try {
      const before = new Set(state.groups.map(group => group.id));
      const data = await api.createGroup(name);
      applyLibraryChange(data);
      const created = state.groups.find(group => !before.has(group.id));
      if (created) {
        state.galleryGroupId = created.id;
        state.gallerySelected = [];
        renderGallery();
      }
      showToast(`已新建分组：${name}`);
    } catch (error) {
      showToast((error && error.message) || '新建分组失败，请重试。');
    }
  }

  async function renameGroupDialog(id) {
    if (isBusy()) return;
    const group = state.groups.find(item => item.id === id);
    if (!group) return;
    const name = await openGalleryDialog({
      title: '重命名分组',
      body: `<p class="gd-hint">原名称：${escapeHTML(group.name)}</p><input class="gd-input" id="gdInput" type="text" maxlength="40" placeholder="输入新的分组名称" value="${escapeHTML(group.name)}" autocomplete="off">`,
      confirmLabel: '保存名称',
      ask: () => {
        const value = $('#gdInput').value.trim();
        if (!value) throw new Error('请输入分组名称。');
        return value;
      }
    });
    if (name == null || name === group.name) return;
    try {
      const data = await api.renameGroup(id, name);
      applyLibraryChange(data);
      showToast(`已重命名为：${name}`);
    } catch (error) {
      showToast((error && error.message) || '重命名失败，请重试。');
    }
  }

  async function deleteGroupDialog(id) {
    if (isBusy()) return;
    const group = state.groups.find(item => item.id === id);
    if (!group) return;
    const count = state.records.filter(record => record.groupId === id).length;
    const mode = await openGalleryDialog({
      title: `删除分组「${group.name}」？`,
      body: `<div class="gd-choices">
        <label class="gd-choice"><input type="radio" name="gdGroupDeleteMode" value="dissolve" checked><span class="gd-choice-name">仅解散分组，作品移到「未分组」</span></label>
        <label class="gd-choice"><input type="radio" name="gdGroupDeleteMode" value="delete"><span class="gd-choice-name">同时删除组内 ${count} 张作品</span><span class="gd-choice-count">不可恢复</span></label>
      </div><p class="gd-hint" style="margin-top:10px;">选择「同时删除」会一并清理本地图片文件。</p>`,
      confirmLabel: '确定',
      danger: true,
      ask: () => {
        const checked = $('#gdBody input[name="gdGroupDeleteMode"]:checked');
        return checked ? checked.value : 'dissolve';
      }
    });
    if (mode == null) return;
    try {
      const data = await api.deleteGroup(id, mode === 'delete');
      state.gallerySelected = [];
      applyLibraryChange(data);
      showToast(mode === 'delete'
        ? `已删除分组「${group.name}」及组内 ${count} 张作品。`
        : `已解散分组「${group.name}」，作品已移到「未分组」。`);
    } catch (error) {
      showToast((error && error.message) || '删除分组失败，请重试。');
    }
  }

  async function deleteSelectedRecordsDialog() {
    if (isBusy()) return;
    const ids = state.gallerySelected.filter(id => recordById(id));
    if (!ids.length) return;
    const ok = await openGalleryDialog({
      title: `删除 ${ids.length} 张作品？`,
      body: `<p>将从本地图库中删除选中的 ${ids.length} 张作品及其图片文件，<b>不可恢复</b>。</p><p class="gd-hint">如果这些图片正被其他保留的作品用作参考图，对应文件会保留。</p>`,
      confirmLabel: '删除',
      danger: true,
      ask: () => true
    });
    if (!ok) return;
    try {
      const data = await api.deleteRecords(ids);
      state.gallerySelected = [];
      applyLibraryChange(data);
      showToast(`已删除 ${ids.length} 张作品。`);
    } catch (error) {
      showToast((error && error.message) || '删除作品失败，请重试。');
    }
  }

  async function moveRecordsToGroup(ids, targetGroupId) {
    if (isBusy() || !ids.length) return;
    try {
      const data = await api.moveRecords(ids, targetGroupId);
      state.gallerySelected = [];
      applyLibraryChange(data);
      showToast(`已把 ${ids.length} 张作品移动到「${targetGroupId ? groupName(targetGroupId) : '未分组'}」。`);
    } catch (error) {
      showToast((error && error.message) || '移动失败，请重试。');
    }
  }

  async function moveSelectedRecordsDialog() {
    if (isBusy()) return;
    const ids = state.gallerySelected.filter(id => recordById(id));
    if (!ids.length) return;
    const unassignedCount = state.records.filter(record => !record.groupId).length;
    const choices = [
      `<label class="gd-choice"><input type="radio" name="gdMoveTarget" value="__none__"><span class="gd-choice-name">未分组</span><span class="gd-choice-count">${unassignedCount} 张</span></label>`,
      ...state.groups.map(group => `<label class="gd-choice"><input type="radio" name="gdMoveTarget" value="${escapeHTML(group.id)}"><span class="gd-choice-name">${escapeHTML(group.name)}</span><span class="gd-choice-count">${state.records.filter(record => record.groupId === group.id).length} 张</span></label>`)
    ];
    if (!state.groups.length) choices.push('<p class="gd-hint">还没有自定义分组，可以先在左侧点「+ 新分组」创建一个。</p>');
    const target = await openGalleryDialog({
      title: `移动 ${ids.length} 张作品`,
      body: `<p class="gd-hint">选择目标分组</p><div class="gd-choices" style="margin-top:8px;">${choices.join('')}</div>`,
      confirmLabel: '移动',
      ask: () => {
        const checked = $('#gdBody input[name="gdMoveTarget"]:checked');
        if (!checked) throw new Error('请选择一个目标分组。');
        return checked.value;
      }
    });
    if (target == null) return;
    await moveRecordsToGroup(ids, target === '__none__' ? null : target);
  }

  function updateFooterCount() {
    if (state.generating) {
      $('#footerCount').textContent = state.progress.total > 1 ? `已完成 ${state.progress.done} / ${state.progress.total} 张` : '正在生成 1 张';
    } else {
      $('#footerCount').textContent = `预计输出 ${state.params.count} 张`;
    }
  }

  function updateBusyUi() {
    const busy = isBusy();
    $('#app').classList.toggle('is-generating', busy);
    $('#sideBody').inert = busy;
    $('#openApiBtn').disabled = busy;
    const gen = $('#generateBtn');
    gen.disabled = busy;
    gen.classList.toggle('is-loading', state.generating);
    $('#generateLabel').textContent = state.generating ? '生成中…' : isEditingResult() ? '修改并生成' : '生成图片';
    $('#generateKbd').classList.toggle('hidden', busy);
    const enhance = $('#enhanceBtn');
    enhance.disabled = busy;
    enhance.innerHTML = icon('spark') + (state.refining ? '润色中…' : '润色');
    updateRefineUndoUI();
    const select = $('#modelSelect');
    if (select) select.disabled = busy || !mainModel();
    $('#changeSourceBtn').disabled = busy;
    $('#addSourceBtn').disabled = busy;
    $('#resetSourceBtn').disabled = busy;
    $('#emptyApiBtn').disabled = busy;
    $('#emptyPickBtn').disabled = busy;
    $('#viewTabCreate').disabled = busy && state.view !== 'create';
    $('#viewTabGallery').disabled = busy && state.view !== 'gallery';
    renderVersionNav();
    updateFooterCount();
  }

  function renderPromptField() {
    $('#promptInput').value = state.promptDraft || '';
    updatePromptCount();
    updateRefineUndoUI();
  }

  function renderAll(options = {}) {
    syncParamsToModel();
    renderMainProfile();
    renderPromptField();
    renderSource();
    renderParams();
    renderStage();
    renderVersionNav();
    renderGallery();
    updateBusyUi();
  }

  /* ============================================================
     Stage error / loader
     ============================================================ */
  function showStageError(message, title = '这次没有生成成功') {
    $('#stageErrorTitle').textContent = title;
    $('#stageErrorText').textContent = message || '请稍后重试。';
    $('#stageError').hidden = false;
  }
  function clearStageError() {
    $('#stageError').hidden = true;
  }

  function expectedGenerationMs() {
    const model = mainModel();
    const resolution = state.params.resolution || null;
    const same = state.records.filter(record =>
      record && model && record.model === model.id &&
      (record.params || {}).resolution === resolution &&
      Number(record.durationMs) > 0
    ).slice(-4);
    if (same.length) {
      return same.reduce((sum, record) => sum + Number(record.durationMs), 0) / same.length;
    }
    if (resolution === '4K') return 120000;
    if (resolution === '2K') return 75000;
    return 45000;
  }

  function estimateLoadingPercent() {
    const total = Math.max(1, Number(state.progress.total) || 1);
    const done = Math.max(0, Math.min(total, Number(state.progress.done) || 0));
    if (done >= total) return 100;
    const now = Date.now();
    const segmentStart = state.progress.segmentStartedAt || state.generationStartedAt || now;
    const elapsed = Math.max(0, now - segmentStart);
    const expected = Math.max(15000, expectedGenerationMs());
    let within;
    if (elapsed <= expected) {
      within = 0.9 * (1 - Math.exp(-3 * elapsed / expected)) / (1 - Math.exp(-3));
    } else {
      within = 0.9 + 0.09 * (1 - Math.exp(-(elapsed - expected) / (expected * 0.55)));
    }
    return Math.min(99, Math.max(0, Math.round(((done + within) / total) * 100)));
  }

  function updateLoaderSubText() {
    let prefix = '';
    if (state.progress.total > 1) prefix = `已完成 ${state.progress.done} / ${state.progress.total} 张 · `;
    const seconds = state.generationStartedAt ? Math.floor((Date.now() - state.generationStartedAt) / 1000) : 0;
    $('#loaderSub').textContent = `${prefix}已用时 ${seconds} 秒 · 请保持窗口打开`;
    const percent = estimateLoadingPercent();
    $('#loaderPercent').textContent = percent + '%';
    $('#loaderFill').style.width = percent + '%';
    $('#loaderBar').setAttribute('aria-valuenow', String(percent));
  }

  function startGenerationTimer(total) {
    stopGenerationTimer();
    state.progress = { done: 0, total: Math.max(1, total), segmentStartedAt: Date.now() };
    state.generationStartedAt = Date.now();
    updateLoaderSubText();
    state.elapsedTimer = setInterval(() => {
      if (state.generating) updateLoaderSubText();
    }, 500);
  }

  function stopGenerationTimer() {
    if (state.elapsedTimer) clearInterval(state.elapsedTimer);
    state.elapsedTimer = null;
    state.generationStartedAt = 0;
  }

  /* ============================================================
     Core creation flow
     ============================================================ */
  function promptPayloadSources() {
    return state.sources.map(source => source.kind === 'record'
      ? { kind: 'record', recordId: source.recordId }
      : { kind: 'upload', file: source.file, thumbFile: source.thumbFile || null, name: source.name });
  }

  async function generate() {
    if (state.promptLab) return;
    if (state.generating) return;
    if (state.refining) { showToast('正在润色提示词，请稍候。'); return; }
    const profile = mainProfile();
    const model = mainModel();
    if (!profile || !profile.hasKey || !model) {
      showToast(profile && profile.hasKey ? '请先在「模型设置」中加载并选择一个图片模型。' : '请先在左上角「模型设置」中配置图片模型与 API Key。');
      openApiModal();
      return;
    }
    const prompt = $('#promptInput').value.trim();
    if (!prompt) {
      const box = $('#promptBox');
      box.style.animation = 'shake .26s ease';
      setTimeout(() => { box.style.animation = ''; }, 300);
      $('#promptInput').focus();
      showToast('先写下你想生成的画面。');
      return;
    }
    if (state.sources.length && !model.capabilities.supportsEdit) {
      showToast('当前模型仅支持文生图，请先清除参考图，或换用支持改图的模型。');
      return;
    }

    const editing = isEditingResult();
    const hadSource = state.sources.length > 0;
    const payload = {
      profileId: profile.id,
      modelId: model.id,
      prompt,
      params: { ...state.params },
      sources: promptPayloadSources()
    };
    clearStageError();
    state.generating = true;
    state.compare = false;
    $('#loaderTitle').textContent = editing
      ? '正在按新提示词修改…'
      : hadSource ? (state.sources.length > 1 ? `正在参考 ${state.sources.length} 张图片生成…` : '正在参考图片生成…') : '正在生成图片…';
    startGenerationTimer(state.params.count);
    renderStage();
    updateBusyUi();

    try {
      const result = await api.generate(payload);
      stopGenerationTimer();
      state.generating = false;
      state.sources = [];
      state.compare = false;
      const records = Array.isArray(result.records) ? result.records : [];
      const last = records.length ? records[records.length - 1] : null;
      applyBackendState(result.state, last ? { selectRecordId: last.id } : {});
      renderAll();
      if (result.warning) {
        showToast(result.warning);
        showStageError(result.warning, '只生成了部分图片');
      } else {
        showToast(records.length > 1 ? `已生成 ${records.length} 张图片，全部保存到本地图库。` : '已生成并保存到本地图库。');
      }
    } catch (error) {
      stopGenerationTimer();
      state.generating = false;
      renderAll();
      const message = (error && error.message) || '生成失败，请稍后重试。';
      showStageError(message, '这次没有生成成功');
      showToast('生成失败，具体原因已显示在画布中。');
    }
  }

  async function continueEdit() {
    if (isBusy()) return;
    const record = activeRecord();
    if (!record) return;
    const model = mainModel();
    if (!model) {
      showToast('请先在「模型设置」中加载并选择图片模型，再继续修改。');
      openApiModal();
      return;
    }
    if (!model.capabilities.supportsEdit) {
      showToast('当前模型仅支持文生图，不支持基于生成结果继续修改。请换用支持改图的模型。');
      return;
    }
    const previousSources = state.sources;
    const sameSingle = previousSources.length === 1 && previousSources[0].kind === 'record' && previousSources[0].recordId === record.id;
    // 「继续修改」是单选修改来源：替换当前参考图列表，而不是不断追加。
    // 需要多张参考图时用「添加图片」主动添加。
    state.sources = [{ kind: 'record', recordId: record.id, file: record.file, name: recordDisplayLabel(record) }];
    state.compare = false;
    clearStageError();
    renderSource();
    renderStage();
    updateBusyUi();
    const input = $('#promptInput');
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
    const versionLabel = recordDisplayLabel(record);
    showToast(sameSingle
      ? `当前修改来源就是 ${versionLabel}，改好提示词后生成即可。`
      : previousSources.length
        ? `已把 ${versionLabel} 设为修改来源（参考图一），原有参考图已替换。`
        : `已把 ${versionLabel} 设为修改来源（参考图一），改好提示词后点「修改并生成」。`);
  }

  function resetSource(showMessage = true) {
    if (!state.sources.length) return;
    state.sources = [];
    state.compare = false;
    renderSource();
    renderStage();
    updateBusyUi();
    if (showMessage) showToast('已清除参考图，接下来按文生图模式生成。');
  }

  async function pickSource() {
    if (isBusy()) return;
    try {
      const result = await api.pickImages();
      if (!result || result.canceled || !Array.isArray(result.assets) || !result.assets.length) return;
      const remaining = Math.max(0, MAX_SOURCES - state.sources.length);
      if (!remaining) {
        showToast(`最多添加 ${MAX_SOURCES} 张参考图，请先移除一张再添加。`);
        return;
      }
      const incoming = result.assets.slice(0, remaining);
      for (const asset of incoming) state.sources.push({ kind: 'upload', ...asset });
      state.compare = false;
      clearStageError();
      renderSource();
      renderStage();
      updateBusyUi();
      if (result.assets.length > incoming.length) {
        showToast(`最多支持 ${MAX_SOURCES} 张参考图，已添加 ${incoming.length} 张。`);
      } else {
        showToast(incoming.length > 1 ? `已添加 ${incoming.length} 张参考图。` : `已添加参考图：${incoming[0].name}`);
      }
    } catch (error) {
      showToast((error && error.message) || '选择图片失败，请重试。');
    }
  }

  function moveSource(index, offset) {
    if (isBusy()) return;
    const target = index + offset;
    if (target < 0 || target >= state.sources.length) return;
    const item = state.sources.splice(index, 1)[0];
    state.sources.splice(target, 0, item);
    state.compare = false;
    renderSource();
    renderStage();
    updateBusyUi();
  }

  function removeSource(index) {
    if (isBusy()) return;
    if (index < 0 || index >= state.sources.length) return;
    const removed = state.sources[index];
    state.sources.splice(index, 1);
    state.compare = false;
    renderSource();
    renderStage();
    updateBusyUi();
    showToast(`已移除${sourceLabel(index)}（${removed.name || '参考图'}）。`);
  }

  function selectRecord(id) {
    if (isBusy()) return;
    const record = recordById(id);
    if (!record) return;
    state.activeId = id;
    state.compare = false;
    state.promptDraft = record.prompt;
    state.refineUndo = null;
    clearStageError();
    renderPromptField();
    renderStage();
    renderVersionNav();
    renderGallery();
  }

  async function exportCurrent() {
    if (isBusy()) return;
    const record = activeRecord();
    if (!record) return;
    try {
      const result = await api.exportImage(record.id);
      if (result && result.canceled) return;
      showToast(`已导出：${result && result.filePath ? result.filePath : record.title}`);
    } catch (error) {
      showToast((error && error.message) || '导出失败，请重试。');
    }
  }

  async function handleModelChange(newId) {
    const profile = mainProfile();
    if (!profile || isBusy()) return;
    const oldId = profile.selectedModel;
    if (newId === oldId) return;
    profile.selectedModel = newId;
    syncParamsToModel();
    renderMainProfile();
    renderSource();
    renderParams();
    renderStage();
    try {
      const data = await api.selectImageModel(newId);
      applyBackendState(data);
      renderAll();
      showToast(`已切换模型：${newId}`);
    } catch (error) {
      profile.selectedModel = oldId;
      renderAll();
      showToast((error && error.message) || '保存模型选择失败。');
    }
  }

  /* ============================================================
     Prompt optimization (prompt lab)
     ============================================================ */
  const MAX_PROMPT_CHARS = 1000;
  const PROMPT_MODES = ['polish', 'enrich', 'concise', 'english', 'custom'];
  const PROMPT_MODE_STORAGE_KEY = 'huijing.promptMode';
  const PROMPT_THINKING_STORAGE_KEY = 'huijing.promptThinking';
  const PROMPT_THINKING_LEVELS = ['auto', 'low', 'medium', 'high', 'xhigh', 'max'];
  const AGENT_STAGE_LABELS = {
    'agent-plan': '理解描述',
    'agent-draft': '起草提示词',
    'agent-check': '逐项核对',
    'agent-revise': '自动修订',
    'agent-followup': '后续修改',
    'agent-upgrade': '升级提示词'
  };
  let promptLabTimer = null;

  function promptLabModel() {
    const assistant = state.profiles.find(profile => profile.id === state.assistantProfileId);
    const model = assistant && Array.isArray(assistant.models)
      ? assistant.models.find(item => item.id === assistant.selectedModel && item.kind === 'text') : null;
    if (!assistant || !assistant.hasKey || !model) return null;
    return { assistant, model };
  }

  function savedPromptMode() {
    try {
      const value = localStorage.getItem(PROMPT_MODE_STORAGE_KEY);
      if (value && value !== 'custom' && PROMPT_MODES.includes(value)) return value;
    } catch { /* storage may be unavailable */ }
    return 'polish';
  }

  function savedPromptThinking() {
    try {
      const value = localStorage.getItem(PROMPT_THINKING_STORAGE_KEY);
      if (value && PROMPT_THINKING_LEVELS.includes(value)) return value;
    } catch { /* storage may be unavailable */ }
    return 'auto';
  }

  function agentPromptEntry(stage) {
    return (state.agentPrompts || []).find(item => item && item.id === stage) || null;
  }

  function promptBaseDraft(lab) {
    return promptBaseDraftForStage(lab, lab.baseStage);
  }

  function promptBaseDraftForStage(lab, stage) {
    if (lab.baseEdits && Object.prototype.hasOwnProperty.call(lab.baseEdits, stage)) return lab.baseEdits[stage];
    const entry = agentPromptEntry(stage);
    return entry ? entry.text : '';
  }

  function promptBaseHasUnsaved(lab) {
    const edits = lab.baseEdits || {};
    return Object.keys(edits).some(stage => {
      const entry = agentPromptEntry(stage);
      return !entry || edits[stage] !== entry.text;
    });
  }

  function stopPromptLabTimer() {
    if (promptLabTimer) {
      clearInterval(promptLabTimer);
      promptLabTimer = null;
    }
  }

  function formatPromptLabElapsed(startedAt) {
    const started = Number(startedAt) || Date.now();
    return `${Math.max(0, Math.floor((Date.now() - started) / 1000))}s`;
  }

  function startPromptLabTimer() {
    stopPromptLabTimer();
    promptLabTimer = setInterval(() => {
      const lab = state.promptLab;
      if (!lab || !lab.loading) {
        stopPromptLabTimer();
        return;
      }
      const elapsed = $('#promptLabElapsed');
      if (elapsed) {
        elapsed.hidden = false;
        elapsed.textContent = formatPromptLabElapsed(lab.startedAt);
      }
    }, 500);
  }

  function createPromptLabSteps() {
    return { plan: 'pending', draft: 'pending', check: 'pending', deliver: 'pending' };
  }

  function resetPromptLabRun(lab) {
    lab.result = '';
    lab.error = '';
    lab.loading = false;
    lab.requestId = null;
    lab.startedAt = 0;
    lab.thinkingChars = 0;
    lab.phase = 'connecting';
    lab.spec = null;
    lab.questions = [];
    lab.awaiting = false;
    lab.check = null;
    lab.passed = false;
    lab.issues = [];
    lab.summary = '';
    lab.revisions = 0;
    lab.checkRounds = 0;
    lab.reply = '';
    lab.answersGiven = '';
    lab.skipQuestions = false;
    lab.step = '';
    lab.steps = createPromptLabSteps();
  }

  function setPromptLabLabel(el, text) {
    if (!el) return;
    if (el.dataset.promptLabSource === text) return;
    el.dataset.promptLabSource = text;
    el.textContent = text;
  }

  function promptLabStatusText(lab) {
    if (lab.loading) {
      if (lab.phase === 'thinking') return '模型正在思考…';
      if (lab.phase === 'planning') return '正在理解你的描述，提取保真清单…';
      if (lab.phase === 'drafting') return '正在起草提示词…';
      if (lab.phase === 'checking') return '正在逐项核对原文…';
      if (lab.phase === 'streaming') return '正在生成提示词…';
      if (lab.phase === 'revising') return '核对发现问题，正在自动修订…';
      return '正在准备 Agent…';
    }
    if (lab.awaiting) return 'Agent 需要你先确认下面的问题。';
    if (lab.error) return 'Agent 这次没有完成，可以重试。';
    const result = String(lab.result || '');
    if (result.trim()) {
      if (result.length > MAX_PROMPT_CHARS) return '优化结果超过 1000 字，暂时不能写入；请改用「精简提纯」，或手动复制需要的部分。';
      const combined = `${lab.original.trimEnd()}\n\n${result.trim()}`;
      if (combined.length > MAX_PROMPT_CHARS) return '优化完成；原文加上结果超过 1000 字，只能「替换原文」或手动精简。';
      if (lab.check && lab.passed === false) return 'Agent 核对仍有问题，可以查看提示后继续修改，或自行决定是否应用。';
      return 'Agent 核对通过，确认后写入提示词。';
    }
    if (lab.mode === 'custom' && !lab.instruction.trim()) return '填写你的要求后，点「开始优化」。';
    return '选择优化方向后，点「开始优化」，Agent 会理解、起草并核对。';
  }

  function renderPromptLabSpec(lab) {
    const box = $('#promptLabSpec');
    const body = $('#promptLabSpecBody');
    const count = $('#promptLabSpecCount');
    if (!box || !body || !count) return;
    if (!lab.spec) {
      box.hidden = true;
      body.textContent = '';
      return;
    }
    box.hidden = false;
    const spec = lab.spec;
    const mustKeep = Array.isArray(spec.mustKeep) ? spec.mustKeep : [];
    const constraints = Array.isArray(spec.constraints) ? spec.constraints : [];
    count.textContent = mustKeep.length + constraints.length ? String(mustKeep.length + constraints.length) : '';
    body.textContent = '';
    if (!mustKeep.length && !constraints.length) {
      const empty = document.createElement('div');
      empty.className = 'promptlab-spec-empty';
      empty.textContent = '没有单独提取到要点，Agent 会直接按原文处理。';
      body.appendChild(empty);
      return;
    }
    for (const [items, labelText] of [[mustKeep, '必须保留'], [constraints, '限制条件']]) {
      if (!items.length) continue;
      const group = document.createElement('div');
      group.className = 'promptlab-spec-group';
      const label = document.createElement('b');
      label.textContent = labelText;
      const tags = document.createElement('div');
      tags.className = 'promptlab-spec-tags';
      for (const item of items) {
        const tag = document.createElement('span');
        tag.className = 'promptlab-spec-tag';
        tag.textContent = item;
        tags.appendChild(tag);
      }
      group.appendChild(label);
      group.appendChild(tags);
      body.appendChild(group);
    }
  }

  function renderPromptLabCheck(lab) {
    const el = $('#promptLabCheck');
    if (!el) return;
    const result = String(lab.result || '').trim();
    if (!lab.check || !result || lab.awaiting) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.textContent = '';
    const passed = lab.check.passed === true;
    el.classList.toggle('is-ok', passed);
    el.classList.toggle('is-warning', !passed);
    if (passed) {
      const mark = document.createElement('span');
      mark.className = 'ok-mark';
      mark.textContent = '✓';
      const title = document.createElement('span');
      title.className = 'promptlab-check-title';
      title.textContent = '核对通过';
      el.appendChild(mark);
      el.appendChild(title);
      return;
    }
    const title = document.createElement('div');
    title.className = 'promptlab-check-title';
    title.textContent = '核对仍有问题';
    el.appendChild(title);
    const issues = Array.isArray(lab.check.issues) ? lab.check.issues : [];
    if (issues.length) {
      const list = document.createElement('ul');
      for (const issue of issues) {
        const li = document.createElement('li');
        li.textContent = issue;
        list.appendChild(li);
      }
      el.appendChild(list);
    }
  }

  function renderPromptLabBase(lab) {
    const toggle = $('#promptLabBaseToggle');
    if (toggle) toggle.setAttribute('aria-expanded', String(!!lab.baseOpen));
    const panel = $('#promptLabBase');
    if (!panel) return;
    panel.hidden = !lab.baseOpen;
    if (!lab.baseOpen) return;
    const edits = lab.baseEdits || {};
    $$('#promptLabBaseTabs [data-base-stage]').forEach(button => {
      const stage = button.dataset.baseStage;
      const active = stage === lab.baseStage;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
      const entry = agentPromptEntry(stage);
      const draft = Object.prototype.hasOwnProperty.call(edits, stage) ? edits[stage] : (entry ? entry.text : '');
      button.classList.toggle('has-draft', !!entry && draft !== entry.text);
    });
    const stage = lab.baseStage;
    const entry = agentPromptEntry(stage);
    const draft = promptBaseDraft(lab);
    const editor = $('#promptLabBaseEditor');
    if (editor) {
      if (document.activeElement !== editor || editor.value !== draft) editor.value = draft;
      editor.disabled = !!lab.loading || !!lab.baseBusy || !entry;
    }
    const dirty = !!entry && draft !== entry.text;
    setPromptLabLabel($('#promptLabBaseFlag'), dirty ? '有未保存修改' : (entry && entry.customized ? '已自定义' : ''));
    const busy = !!lab.baseBusy;
    let status = lab.baseMessage || '';
    if (busy) {
      status = lab.baseMessage || (lab.baseBusyKind === 'upgrade' ? '模型正在判断合理性并升级…'
        : lab.baseBusyKind === 'upgrade-all' ? '正在逐个升级全部基准提示词…'
        : lab.baseBusyKind === 'reset' ? '正在恢复默认…' : '正在保存…');
    }
    const statusEl = $('#promptLabBaseStatus');
    if (statusEl) {
      statusEl.classList.toggle('is-error', !!lab.baseMessageIsError);
      setPromptLabLabel(statusEl, status);
    }
    const saveBtn = $('#promptLabBaseSaveBtn');
    if (saveBtn) saveBtn.disabled = busy || !!lab.loading || !dirty;
    const resetBtn = $('#promptLabBaseResetBtn');
    if (resetBtn) resetBtn.disabled = busy || !!lab.loading || (!dirty && !(entry && entry.customized));
    const upgradeBtn = $('#promptLabBaseUpgradeBtn');
    if (upgradeBtn) upgradeBtn.disabled = busy || !!lab.loading || !entry || !draft.trim();
    const upgradeAllBtn = $('#promptLabBaseUpgradeAllBtn');
    if (upgradeAllBtn) {
      const anyUpgradable = Object.keys(AGENT_STAGE_LABELS)
        .some(stage => agentPromptEntry(stage) && promptBaseDraftForStage(lab, stage).trim());
      upgradeAllBtn.disabled = busy || !!lab.loading || !anyUpgradable;
    }
  }

  function togglePromptLabBase() {
    const lab = state.promptLab;
    if (!lab) return;
    lab.baseOpen = !lab.baseOpen;
    if (lab.baseOpen && !lab.baseStage) lab.baseStage = 'agent-draft';
    lab.baseMessage = '';
    lab.baseMessageIsError = false;
    renderPromptLab();
  }

  function selectPromptBaseStage(stage) {
    const lab = state.promptLab;
    if (!lab || !stage || lab.baseStage === stage) return;
    lab.baseStage = stage;
    lab.baseMessage = '';
    lab.baseMessageIsError = false;
    renderPromptLab();
  }

  function updatePromptBaseDraft(value) {
    const lab = state.promptLab;
    if (!lab || lab.loading || lab.baseBusy) return;
    const stage = lab.baseStage;
    const entry = agentPromptEntry(stage);
    if (!entry) return;
    const text = String(value == null ? '' : value);
    if (text === entry.text) delete lab.baseEdits[stage];
    else lab.baseEdits[stage] = text;
    lab.baseMessage = '';
    lab.baseMessageIsError = false;
    renderPromptLabBase(lab);
  }

  async function savePromptBaseDraft() {
    const lab = state.promptLab;
    if (!lab || lab.baseBusy || lab.loading) return;
    const stage = lab.baseStage;
    const text = promptBaseDraft(lab);
    if (!text.trim()) {
      lab.baseMessage = '基准提示词不能为空。';
      lab.baseMessageIsError = true;
      renderPromptLabBase(lab);
      return;
    }
    lab.baseBusy = true;
    lab.baseBusyKind = 'save';
    lab.baseMessage = '';
    lab.baseMessageIsError = false;
    renderPromptLab();
    try {
      const list = await api.saveAgentPrompt({ stage, text });
      if (state.promptLab !== lab) return;
      if (Array.isArray(list)) state.agentPrompts = list;
      delete lab.baseEdits[stage];
      lab.baseMessage = '已保存，下一次优化生效。';
    } catch (error) {
      if (state.promptLab !== lab) return;
      lab.baseMessage = (error && error.message) || '保存失败，请重试。';
      lab.baseMessageIsError = true;
    } finally {
      if (state.promptLab === lab) {
        lab.baseBusy = false;
        lab.baseBusyKind = '';
        renderPromptLab();
      }
    }
  }

  async function resetPromptBase() {
    const lab = state.promptLab;
    if (!lab || lab.baseBusy || lab.loading) return;
    const stage = lab.baseStage;
    lab.baseBusy = true;
    lab.baseBusyKind = 'reset';
    lab.baseMessage = '';
    lab.baseMessageIsError = false;
    renderPromptLab();
    try {
      const list = await api.resetAgentPrompt(stage);
      if (state.promptLab !== lab) return;
      if (Array.isArray(list)) state.agentPrompts = list;
      delete lab.baseEdits[stage];
      lab.baseMessage = '已恢复默认。';
    } catch (error) {
      if (state.promptLab !== lab) return;
      lab.baseMessage = (error && error.message) || '保存失败，请重试。';
      lab.baseMessageIsError = true;
    } finally {
      if (state.promptLab === lab) {
        lab.baseBusy = false;
        lab.baseBusyKind = '';
        renderPromptLab();
      }
    }
  }

  async function upgradePromptBase() {
    const lab = state.promptLab;
    if (!lab || lab.baseBusy || lab.loading) return;
    const stage = lab.baseStage;
    const text = promptBaseDraft(lab);
    if (!text.trim()) {
      lab.baseMessage = '基准提示词不能为空。';
      lab.baseMessageIsError = true;
      renderPromptLabBase(lab);
      return;
    }
    const context = promptLabModel();
    if (!context) {
      lab.baseMessage = '请先在「模型设置」中配置提示词模型，再使用润色。';
      lab.baseMessageIsError = true;
      renderPromptLab();
      return;
    }
    lab.baseBusy = true;
    lab.baseBusyKind = 'upgrade';
    lab.baseMessage = '';
    lab.baseMessageIsError = false;
    renderPromptLab();
    try {
      const result = await api.upgradeAgentPrompt({
        stage, text, thinkingLevel: lab.thinking,
        profileId: context.assistant.id, modelId: context.assistant.selectedModel
      });
      if (state.promptLab !== lab) return;
      if (!result || typeof result.upgraded !== 'string' || !result.upgraded.trim()) throw new Error('模型返回的升级结果不完整，请重试。');
      lab.baseEdits[stage] = result.upgraded;
      lab.baseBusyKind = 'save';
      renderPromptLab();
      const list = await api.saveAgentPrompt({ stage, text: result.upgraded });
      if (state.promptLab !== lab) return;
      if (Array.isArray(list)) state.agentPrompts = list;
      delete lab.baseEdits[stage];
      lab.baseMessage = '已升级并启用。';
    } catch (error) {
      if (state.promptLab !== lab) return;
      lab.baseMessage = (error && error.message) || '升级失败，请重试。';
      lab.baseMessageIsError = true;
    } finally {
      if (state.promptLab === lab) {
        lab.baseBusy = false;
        lab.baseBusyKind = '';
        renderPromptLab();
      }
    }
  }

  async function upgradeAllPromptBase() {
    const lab = state.promptLab;
    if (!lab || lab.baseBusy || lab.loading) return;
    const context = promptLabModel();
    if (!context) {
      lab.baseMessage = '请先在「模型设置」中配置提示词模型，再使用润色。';
      lab.baseMessageIsError = true;
      renderPromptLab();
      return;
    }
    const stages = Object.keys(AGENT_STAGE_LABELS).filter(stage => agentPromptEntry(stage));
    if (!stages.length) {
      lab.baseMessage = '没有可升级的基准提示词。';
      lab.baseMessageIsError = true;
      renderPromptLabBase(lab);
      return;
    }
    lab.baseBusy = true;
    lab.baseBusyKind = 'upgrade-all';
    lab.baseMessage = '正在逐个升级全部基准提示词…';
    lab.baseMessageIsError = false;
    renderPromptLab();
    let upgradedCount = 0;
    const failures = [];
    try {
      for (let index = 0; index < stages.length; index++) {
        if (state.promptLab !== lab) return;
        const stage = stages[index];
        const label = AGENT_STAGE_LABELS[stage] || stage;
        const text = promptBaseDraftForStage(lab, stage);
        if (!text.trim()) {
          failures.push(`${label}：内容为空`);
          continue;
        }
        lab.baseMessage = `正在升级 ${index + 1} / ${stages.length}：${label}…`;
        lab.baseMessageIsError = false;
        renderPromptLabBase(lab);
        try {
          const result = await api.upgradeAgentPrompt({
            stage, text, thinkingLevel: lab.thinking,
            profileId: context.assistant.id, modelId: context.assistant.selectedModel
          });
          if (state.promptLab !== lab) return;
          if (!result || typeof result.upgraded !== 'string' || !result.upgraded.trim()) throw new Error('模型返回的升级结果不完整，请重试。');
          lab.baseEdits[stage] = result.upgraded;
          const list = await api.saveAgentPrompt({ stage, text: result.upgraded });
          if (state.promptLab !== lab) return;
          if (Array.isArray(list)) state.agentPrompts = list;
          delete lab.baseEdits[stage];
          upgradedCount++;
          renderPromptLabBase(lab);
        } catch (error) {
          if (state.promptLab !== lab) return;
          const reason = String((error && error.message) || '升级失败').replace(/\s+/g, ' ').trim();
          failures.push(`${label}：${reason.slice(0, 120)}`);
        }
      }
      if (state.promptLab !== lab) return;
      if (!failures.length) {
        lab.baseMessage = `已升级并启用全部 ${upgradedCount} 个阶段。`;
        lab.baseMessageIsError = false;
      } else {
        lab.baseMessage = `已升级 ${upgradedCount} / ${stages.length} 个阶段；失败：${failures.join('；')}`;
        lab.baseMessageIsError = upgradedCount === 0;
      }
    } finally {
      if (state.promptLab === lab) {
        lab.baseBusy = false;
        lab.baseBusyKind = '';
        renderPromptLab();
      }
    }
  }

  function openPromptLab() {
    if (isBusy() || state.promptLab) return;
    const prompt = $('#promptInput').value.trim();
    if (!prompt) {
      showToast('先写下画面或修改想法，再使用润色。');
      $('#promptInput').focus();
      return;
    }
    if (prompt.length > MAX_PROMPT_CHARS) {
      showToast('提示词超过 1000 字，请先精简后再优化。');
      return;
    }
    if (!promptLabModel()) {
      showToast('请先在「模型设置」中配置提示词模型，再使用润色。');
      openApiModal({ focusRole: 'prompt' });
      return;
    }
    state.promptLab = {
      mode: savedPromptMode(),
      instruction: '',
      original: prompt,
      refCount: state.sources.length
    };
    resetPromptLabRun(state.promptLab);
    state.promptLab.reply = '';
    state.promptLab.thinking = savedPromptThinking();
    state.promptLab.baseOpen = false;
    state.promptLab.baseStage = 'agent-draft';
    state.promptLab.baseEdits = {};
    state.promptLab.baseBusy = false;
    state.promptLab.baseBusyKind = '';
    state.promptLab.baseMessage = '';
    state.promptLab.baseMessageIsError = false;
    if (!state.agentPrompts.length) {
      api.getAgentPrompts().then(list => {
        if (Array.isArray(list)) {
          state.agentPrompts = list;
          if (state.promptLab) renderPromptLab();
        }
      }).catch(() => {});
    }
    $('#promptLabInstruction').value = '';
    const replyInput = $('#promptLabReply');
    if (replyInput) replyInput.value = '';
    renderPromptLab();
    $('#promptLabModal').classList.add('open');
    $('#promptLabModal').setAttribute('aria-hidden', 'false');
    setTimeout(() => {
      if (state.promptLab) $('.promptlab-modal').focus({ preventScroll: true });
    }, 70);
  }

  function closePromptLab(options = {}) {
    const lab = state.promptLab;
    if (!lab) return;
    stopPromptLabTimer();
    if (lab.loading && lab.requestId) {
      try { api.cancelPromptAgent(lab.requestId).catch(() => {}); } catch { /* ignore */ }
    }
    state.promptLab = null;
    state.refining = false;
    updateBusyUi();
    const modal = $('#promptLabModal');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    if (document.activeElement && modal.contains(document.activeElement)) document.activeElement.blur();
    if (!options.noFocus) $('#enhanceBtn').focus({ preventScroll: true });
  }

  function renderPromptLab() {
    const lab = state.promptLab;
    const modal = $('#promptLabModal');
    if (!lab || !modal) return;
    const loading = !!lab.loading;
    const result = String(lab.result || '');
    const awaiting = !!lab.awaiting && !loading;
    const showQuestions = awaiting && Array.isArray(lab.questions) && lab.questions.length > 0;
    modal.dataset.state = loading ? 'loading' : lab.error ? 'error' : awaiting ? 'awaiting' : result.trim() ? 'done' : 'idle';
    $$('#promptLabModal [data-prompt-mode]').forEach(button => {
      const active = button.dataset.promptMode === lab.mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    $('#promptLabCustom').hidden = lab.mode !== 'custom';
    const instruction = $('#promptLabInstruction');
    if (document.activeElement !== instruction || instruction.value !== lab.instruction) instruction.value = lab.instruction;
    instruction.disabled = loading;
    $('#promptLabInstructionCount').textContent = `${lab.instruction.length} / 200`;
    const refNote = $('#promptLabRefNote');
    refNote.hidden = !lab.refCount;
    refNote.textContent = lab.refCount ? '已带上参考图一起理解；仅支持视觉的提示词模型能看到图片。' : '';
    const thinkingSelect = $('#promptLabThinking');
    if (thinkingSelect) {
      const thinking = lab.thinking || 'auto';
      if (thinkingSelect.value !== thinking) thinkingSelect.value = thinking;
      thinkingSelect.disabled = loading || !!lab.baseBusy;
    }
    renderPromptLabBase(lab);
    $('#promptLabOriginal').textContent = lab.original;
    $('#promptLabOriginalCount').textContent = `${lab.original.length} / ${MAX_PROMPT_CHARS}`;
    $$('#promptLabAgent .pa-step').forEach(el => {
      const status = lab.steps && lab.steps[el.dataset.agentStep] || 'pending';
      el.classList.toggle('is-active', status === 'active');
      el.classList.toggle('is-done', status === 'done');
      el.classList.toggle('is-warning', status === 'warning');
    });
    renderPromptLabSpec(lab);
    const questionsEl = $('#promptLabQuestions');
    if (questionsEl) {
      questionsEl.hidden = !showQuestions;
      if (showQuestions) {
        const list = $('#promptLabQuestionsList');
        list.textContent = '';
        for (const question of lab.questions) {
          const li = document.createElement('li');
          li.textContent = question;
          list.appendChild(li);
        }
      }
    }
    const resultEl = $('#promptLabResult');
    resultEl.hidden = showQuestions;
    resultEl.textContent = result;
    resultEl.classList.toggle('is-streaming', loading && lab.phase === 'streaming');
    $('#promptLabResultCount').textContent = `${result.length} / ${MAX_PROMPT_CHARS}`;
    const empty = $('#promptLabEmpty');
    const showEmpty = !result.trim() && !lab.error && !showQuestions;
    empty.hidden = !showEmpty;
    if (showEmpty) {
      if (loading) setPromptLabLabel(empty, 'Agent 正在工作，请稍候…');
      else if (lab.mode === 'custom' && !lab.instruction.trim()) setPromptLabLabel(empty, '填写你的优化要求，再让 Agent 开始。');
      else setPromptLabLabel(empty, 'Agent 还没有开始。');
    }
    const errorEl = $('#promptLabError');
    errorEl.hidden = !lab.error;
    errorEl.textContent = lab.error || '';
    renderPromptLabCheck(lab);
    const hasResult = !!result.trim();
    const customReady = lab.mode !== 'custom' || !!lab.instruction.trim();
    const tooLong = result.length > MAX_PROMPT_CHARS;
    const combined = `${lab.original.trimEnd()}\n\n${result.trim()}`;
    const startIdle = !hasResult && !lab.error && !awaiting && !loading;
    const canApply = !loading && hasResult && !tooLong && !lab.error;
    const canAppend = canApply && combined.length <= MAX_PROMPT_CHARS;
    const retryBtn = $('#promptLabRetryBtn');
    retryBtn.hidden = awaiting;
    setPromptLabLabel(retryBtn, loading ? 'Agent 正在工作…' : startIdle ? '开始优化' : '重新生成');
    retryBtn.classList.toggle('btn-primary', startIdle);
    retryBtn.classList.toggle('promptlab-ghost-btn', !startIdle);
    retryBtn.disabled = loading || awaiting || !customReady || !!lab.baseBusy;
    $('#promptLabApplyBtn').hidden = !hasResult;
    $('#promptLabAppendBtn').hidden = !hasResult;
    $('#promptLabApplyBtn').disabled = !canApply;
    $('#promptLabAppendBtn').disabled = !canAppend;
    setPromptLabLabel($('#promptLabStatus'), promptLabStatusText(lab));
    const elapsed = $('#promptLabElapsed');
    if (elapsed) {
      elapsed.hidden = !loading || !lab.startedAt;
      elapsed.textContent = loading && lab.startedAt ? formatPromptLabElapsed(lab.startedAt) : '';
    }
    const showChat = awaiting || (!loading && hasResult && !lab.error);
    const chat = $('#promptLabChat');
    if (chat) chat.hidden = !showChat;
    if (showChat) {
      const chatLabel = $('#promptLabChatLabel');
      setPromptLabLabel(chatLabel, awaiting ? '你的回答（也可以留空，直接跳过）' : '继续告诉 Agent 怎么改');
      const replyInput = $('#promptLabReply');
      if (replyInput) {
        if (document.activeElement !== replyInput || replyInput.value !== lab.reply) replyInput.value = lab.reply;
        replyInput.disabled = loading;
      }
      setPromptLabLabel($('#promptLabReplyBtn'), awaiting ? '回答并继续' : '发送');
      const replyBtn = $('#promptLabReplyBtn');
      if (replyBtn) replyBtn.disabled = loading || !lab.reply.trim();
      const skipBtn = $('#promptLabSkipQuestionsBtn');
      if (skipBtn) skipBtn.hidden = !awaiting;
    }
  }

  function setPromptLabMode(mode) {
    const lab = state.promptLab;
    if (!lab || !PROMPT_MODES.includes(mode)) return;
    if (lab.mode === mode) return;
    stopPromptLabTimer();
    const requestId = lab.requestId;
    const wasLoading = lab.loading;
    if (wasLoading && requestId) {
      try { api.cancelPromptAgent(requestId).catch(() => {}); } catch { /* ignore */ }
    }
    lab.mode = mode;
    resetPromptLabRun(lab);
    try { if (mode !== 'custom') localStorage.setItem(PROMPT_MODE_STORAGE_KEY, mode); } catch { /* storage may be unavailable */ }
    if (wasLoading) {
      state.refining = false;
      updateBusyUi();
    }
    renderPromptLab();
    if (mode === 'custom') {
      const input = $('#promptLabInstruction');
      if (input) setTimeout(() => { if (state.promptLab) input.focus(); }, 30);
    }
  }

  function startPromptLabRequest(kind = 'fresh') {
    const lab = state.promptLab;
    if (!lab || lab.loading) return;
    const prompt = lab.original.trim();
    if (!prompt) return;
    if (promptBaseHasUnsaved(lab)) {
      lab.baseOpen = true;
      lab.baseMessage = '有未保存修改，请先点击「保存修改」，或点「恢复默认」。';
      lab.baseMessageIsError = true;
      renderPromptLab();
      showToast('有未保存修改，请先点击「保存修改」，或点「恢复默认」。');
      return;
    }
    if (lab.mode === 'custom' && !lab.instruction.trim()) {
      lab.result = '';
      lab.error = '';
      renderPromptLab();
      return;
    }
    const context = promptLabModel();
    if (!context) {
      closePromptLab({ noFocus: true });
      showToast('请先在「模型设置」中配置提示词模型，再使用润色。');
      openApiModal({ focusRole: 'prompt' });
      return;
    }
    const answerText = lab.reply.trim();
    if (kind === 'answers' && !answerText) return;
    if (kind === 'followup' && (!answerText || !String(lab.result || '').trim())) return;
    if (kind === 'answers' || kind === 'skip') {
      if (!lab.spec) kind = 'fresh';
    }
    const requestId = `pla-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const payload = {
      requestId,
      profileId: context.assistant.id,
      modelId: context.assistant.selectedModel,
      prompt,
      sources: promptPayloadSources(),
      mode: lab.mode,
      instruction: lab.mode === 'custom' ? lab.instruction.trim() : '',
      thinkingLevel: lab.thinking || 'auto'
    };
    if (kind === 'fresh') {
      resetPromptLabRun(lab);
      lab.step = 'plan';
    } else if (kind === 'answers' || kind === 'skip') {
      payload.spec = lab.spec;
      payload.answers = kind === 'answers' ? answerText : '';
      payload.skipQuestions = kind === 'skip';
      if (kind === 'answers') lab.answersGiven = answerText;
      else lab.answersGiven = '';
      lab.skipQuestions = kind === 'skip';
      lab.result = '';
      lab.error = '';
      lab.check = null;
      lab.passed = false;
      lab.issues = [];
      lab.summary = '';
      lab.revisions = 0;
      lab.checkRounds = 0;
      lab.awaiting = false;
      lab.questions = [];
      lab.reply = '';
      lab.step = 'draft';
      lab.steps = { plan: 'done', draft: 'pending', check: 'pending', deliver: 'pending' };
    } else if (kind === 'followup') {
      payload.previousResult = lab.result;
      payload.followUp = answerText;
      payload.spec = lab.spec;
      payload.answers = lab.answersGiven || '';
      payload.skipQuestions = lab.skipQuestions === true;
      lab.result = '';
      lab.error = '';
      lab.check = null;
      lab.passed = false;
      lab.issues = [];
      lab.summary = '';
      lab.revisions = 0;
      lab.checkRounds = 0;
      lab.awaiting = false;
      lab.questions = [];
      lab.reply = '';
      lab.phase = 'connecting';
      lab.step = 'draft';
      lab.steps = { plan: 'done', draft: 'pending', check: 'pending', deliver: 'pending' };
    }
    lab.loading = true;
    lab.requestId = requestId;
    lab.startedAt = Date.now();
    lab.thinkingChars = 0;
    lab.phase = 'connecting';
    state.refining = true;
    updateBusyUi();
    renderPromptLab();
    startPromptLabTimer();
    api.runPromptAgent(payload).then(result => {
      if (state.promptLab !== lab || lab.requestId !== requestId) return;
      stopPromptLabTimer();
      lab.loading = false;
      lab.requestId = null;
      lab.phase = 'done';
      state.refining = false;
      updateBusyUi();
      if (result && result.canceled) {
        lab.phase = 'connecting';
        renderPromptLab();
        return;
      }
      if (result && result.status === 'awaiting_answers') {
        lab.awaiting = true;
        lab.questions = Array.isArray(result.questions) ? result.questions : [];
        lab.spec = result.spec || lab.spec;
        lab.result = '';
        lab.error = '';
        lab.phase = 'awaiting';
        lab.step = '';
        lab.steps.plan = 'done';
      } else if (result && result.status === 'done') {
        lab.awaiting = false;
        lab.questions = [];
        lab.spec = result.spec || lab.spec;
        lab.result = String(result.result || lab.result || '');
        lab.passed = !!result.passed;
        lab.issues = Array.isArray(result.issues) ? result.issues : [];
        lab.summary = result.summary || '';
        lab.check = { passed: lab.passed, issues: lab.issues.slice(), summary: lab.summary };
        lab.revisions = Number(result.revisions) || 0;
        lab.checkRounds = Number(result.checkRounds) || 0;
        lab.error = '';
        lab.phase = 'done';
        lab.step = '';
        lab.steps.plan = 'done';
        lab.steps.draft = 'done';
        lab.steps.check = lab.passed ? 'done' : 'warning';
        lab.steps.deliver = lab.passed ? 'done' : 'warning';
      } else {
        lab.result = String((result && result.text) || lab.result || '');
        lab.phase = 'done';
        lab.steps.draft = 'done';
        lab.steps.check = 'done';
        lab.steps.deliver = 'done';
      }
      renderPromptLab();
      if (lab.awaiting) {
        setTimeout(() => {
          if (state.promptLab === lab) {
            const replyInput = $('#promptLabReply');
            if (replyInput) replyInput.focus({ preventScroll: true });
          }
        }, 30);
      }
    }).catch(error => {
      if (state.promptLab !== lab || lab.requestId !== requestId) return;
      stopPromptLabTimer();
      lab.loading = false;
      lab.requestId = null;
      lab.phase = 'error';
      lab.error = (error && error.message) || '提示词润色失败，请重试。';
      if (lab.step && lab.steps && lab.steps[lab.step] === 'active') lab.steps[lab.step] = 'warning';
      state.refining = false;
      updateBusyUi();
      renderPromptLab();
    });
  }

  function handlePromptAgentEvent(payload) {
    const lab = state.promptLab;
    if (!lab || !payload || lab.requestId !== payload.requestId) return;
    if (payload.type === 'thinking') {
      if (lab.loading) {
        lab.phase = 'thinking';
        setPromptLabLabel($('#promptLabStatus'), promptLabStatusText(lab));
      }
      return;
    }
    if (payload.type === 'plan') {
      lab.spec = payload.spec || lab.spec;
      lab.questions = Array.isArray(payload.questions) ? payload.questions : [];
      renderPromptLab();
      return;
    }
    if (payload.type === 'stage') {
      const stage = payload.stage;
      if (stage === 'plan') {
        if (payload.status === 'running') { lab.step = 'plan'; lab.steps.plan = 'active'; lab.phase = 'planning'; }
        else if (payload.status === 'done') { if (lab.step === 'plan') lab.step = ''; lab.steps.plan = 'done'; }
        else if (payload.status === 'error') { lab.steps.plan = 'warning'; }
      } else if (stage === 'draft') {
        if (payload.status === 'running') {
          lab.step = 'draft'; lab.steps.draft = 'active'; lab.phase = 'drafting';
          lab.result = ''; lab.check = null; lab.passed = false; lab.issues = []; lab.summary = '';
          lab.awaiting = false; lab.questions = [];
        } else if (payload.status === 'done') {
          lab.steps.draft = 'done';
          if (typeof payload.text === 'string' && payload.text) lab.result = payload.text;
        } else if (payload.status === 'error') { lab.steps.draft = 'warning'; }
      } else if (stage === 'check') {
        if (payload.status === 'running') { lab.step = 'check'; lab.steps.check = 'active'; lab.phase = 'checking'; }
        else if (payload.status === 'done') { lab.steps.check = 'done'; if (lab.step === 'check') lab.step = ''; }
        else if (payload.status === 'warning') { lab.steps.check = 'warning'; }
      } else if (stage === 'revise') {
        if (payload.status === 'running') {
          lab.step = 'revise'; lab.steps.check = 'active'; lab.phase = 'revising';
          lab.result = ''; lab.check = null; lab.passed = false; lab.issues = []; lab.summary = '';
        } else if (payload.status === 'done') {
          if (typeof payload.text === 'string' && payload.text) lab.result = payload.text;
        }
      } else if (stage === 'deliver') {
        lab.step = 'deliver';
        lab.steps.deliver = payload.status === 'done' ? 'done' : 'warning';
      }
      renderPromptLab();
      return;
    }
    if (payload.type === 'delta') {
      if (payload.stage === 'draft' || payload.stage === 'revise') {
        lab.result = (lab.result || '') + (payload.delta || '');
        lab.phase = 'streaming';
        const resultEl = $('#promptLabResult');
        if (resultEl) {
          resultEl.textContent = lab.result;
          resultEl.classList.add('is-streaming');
          resultEl.scrollTop = resultEl.scrollHeight;
        }
        const count = $('#promptLabResultCount');
        if (count) count.textContent = `${lab.result.length} / ${MAX_PROMPT_CHARS}`;
        const empty = $('#promptLabEmpty');
        if (empty) empty.hidden = true;
        const checkEl = $('#promptLabCheck');
        if (checkEl) checkEl.hidden = true;
        setPromptLabLabel($('#promptLabStatus'), promptLabStatusText(lab));
      }
      return;
    }
    if (payload.type === 'check') {
      lab.check = {
        passed: !!payload.passed,
        issues: Array.isArray(payload.issues) ? payload.issues : [],
        summary: payload.summary || ''
      };
      lab.passed = !!payload.passed;
      lab.issues = lab.check.issues;
      lab.summary = payload.summary || '';
      lab.checkRounds = Number(payload.round) || lab.checkRounds || 1;
      renderPromptLab();
    }
  }

  function applyPromptLab(kind) {
    const lab = state.promptLab;
    if (!lab || lab.loading) return;
    const before = lab.original;
    const result = String(lab.result || '').trim();
    if (!result || result.length > MAX_PROMPT_CHARS) return;
    const next = kind === 'append' ? `${before.trimEnd()}\n\n${result}` : result;
    if (next.length > MAX_PROMPT_CHARS) return;
    state.refineUndo = { before, after: next };
    state.promptDraft = next;
    $('#promptInput').value = next;
    updatePromptCount();
    closePromptLab({ noFocus: true });
    $('#promptInput').focus();
    updateRefineUndoUI();
    showToast(kind === 'append'
      ? '已把优化结果追加到原文。可继续编辑，或点「撤销润色」恢复原文。'
      : '已应用优化后的提示词。可继续编辑，或点「撤销润色」恢复原文。');
  }

  function updatePromptLabInstruction(value) {
    const lab = state.promptLab;
    if (!lab) return;
    const next = String(value || '').slice(0, 200);
    if (lab.instruction === next) return;
    const wasLoading = lab.loading;
    const requestId = lab.requestId;
    if (wasLoading && requestId) {
      try { api.cancelPromptAgent(requestId).catch(() => {}); } catch { /* ignore */ }
    }
    lab.instruction = next;
    resetPromptLabRun(lab);
    if (wasLoading) {
      state.refining = false;
      updateBusyUi();
    }
    renderPromptLab();
  }

  function updatePromptLabReply(value) {
    const lab = state.promptLab;
    if (!lab) return;
    lab.reply = String(value || '').slice(0, 800);
    const replyBtn = $('#promptLabReplyBtn');
    if (replyBtn) replyBtn.disabled = lab.loading || !lab.reply.trim();
  }

  function submitPromptLabReply() {
    const lab = state.promptLab;
    if (!lab || lab.loading || !lab.reply.trim()) return;
    if (lab.awaiting) startPromptLabRequest('answers');
    else if (String(lab.result || '').trim()) startPromptLabRequest('followup');
  }

  /* ============================================================
     Model settings modal (two roles: image + prompt)
     ============================================================ */
  function providerPresetsFor(role) {
    return (state.providerPresets || []).filter(preset => Array.isArray(preset.roles) && preset.roles.includes(role));
  }

  function providerPresetById(role, id) {
    return providerPresetsFor(role).find(preset => preset.id === id) || null;
  }

  function presetModelList(preset, role) {
    if (!preset || !preset.models || !Array.isArray(preset.models[role])) return [];
    return deepClone(preset.models[role]);
  }

  function preferredModelId(models) {
    const preferred = (models || []).find(model => model.recommended) || (models || [])[0] || null;
    return preferred ? preferred.id : null;
  }

  function draftFromProfile(role, profile) {
    if (!profile) {
      const preferredPresetId = role === 'image' ? 'gemini' : 'deepseek';
      const preset = providerPresetById(role, preferredPresetId) || providerPresetsFor(role)[0] || null;
      const models = presetModelList(preset, role);
      return {
        role, sourceId: null, sourceProfile: null, preset: preset ? preset.id : 'proxy', proxyName: '',
        protocol: preset ? preset.protocol : (role === 'prompt' ? 'openai' : 'gemini'),
        baseUrl: preset ? preset.baseUrl : '',
        apiKey: '', hasKey: false, models, selectedModel: preferredModelId(models),
        modelsFromPreset: models.length > 0, showKey: false,
        loading: false, requestSeq: 0, error: null, notice: null,
        advancedOpen: false, manualId: '', manualSupportsEdit: true, enabled: true
      };
    }
    const presetId = profile.preset || 'proxy';
    let models = (profile.models || []).filter(model => role === 'prompt' ? model.kind === 'text' : model.kind === 'image');
    let modelsFromPreset = false;
    let selectedModel = models.some(model => model.id === profile.selectedModel) ? profile.selectedModel : null;
    if (!models.length) {
      const curated = presetModelList(providerPresetById(role, presetId), role);
      if (curated.length) {
        models = curated;
        modelsFromPreset = true;
        selectedModel = preferredModelId(curated);
      }
    }
    const proxyName = presetId === 'proxy' && profile.name && profile.name !== '自定义中转站' && profile.name !== '自定义代理'
      ? profile.name : '';
    return {
      role, sourceId: profile.id, sourceProfile: deepClone(profile), preset: presetId, proxyName,
      protocol: profile.protocol,
      baseUrl: profile.baseUrl || '',
      apiKey: '', hasKey: !!profile.hasKey, models, selectedModel, modelsFromPreset, showKey: false,
      loading: false, requestSeq: 0, error: null, notice: null,
      advancedOpen: false, manualId: '', manualSupportsEdit: true, enabled: true
    };
  }

  function currentModal(role) {
    return state.modal ? state.modal[role] : null;
  }

  function anyKey(draft) {
    return !!draft && (draft.hasKey || !!String(draft.apiKey || '').trim());
  }

  function clearGlobalError() {
    if (!state.modal || !state.modal.globalError) return;
    state.modal.globalError = '';
    $('#msGlobalError').hidden = true;
  }

  function changeProtocol(role, protocol) {
    const draft = currentModal(role);
    if (!draft || draft.protocol === protocol) return;
    if (!ROLE_PROTOCOLS[role].some(item => item.value === protocol)) return;
    draft.protocol = protocol;
    draft.sourceId = null;
    draft.sourceProfile = null;
    draft.hasKey = false;
    draft.models = [];
    draft.selectedModel = null;
    draft.modelsFromPreset = false;
    draft.manualId = '';
    draft.error = null;
    draft.notice = null;
    draft.requestSeq = (Number(draft.requestSeq) || 0) + 1;
    renderCard(role);
    updateSaveButtonState();
  }

  /**
   * Swap the provider preset: built-in providers get their official Base URL +
   * protocol and a curated model list; "自定义代理" starts blank for the user
   * to name and configure. Nothing is sent to the network here.
   */
  function selectPreset(role, presetId) {
    const modal = state.modal;
    const draft = modal && modal[role];
    if (!modal || !draft || draft.loading || modal.saving) return;
    if (role === 'prompt' && !draft.enabled) return;
    if (draft.preset === presetId) return;
    const preset = providerPresetById(role, presetId);
    if (!preset) return;
    draft.preset = preset.id;
    draft.protocol = preset.protocol;
    draft.baseUrl = preset.baseUrl || '';
    draft.proxyName = '';
    draft.sourceId = null;
    draft.sourceProfile = null;
    draft.hasKey = false;
    draft.apiKey = '';
    draft.showKey = false;
    draft.models = presetModelList(preset, role);
    draft.modelsFromPreset = draft.models.length > 0;
    draft.selectedModel = preferredModelId(draft.models);
    draft.manualId = '';
    draft.error = null;
    draft.notice = null;
    draft.requestSeq = (Number(draft.requestSeq) || 0) + 1;
    renderCard(role);
    updateSaveButtonState();
  }

  function renderCardStatus(role) {
    const draft = currentModal(role);
    if (!draft) return;
    const box = $('#' + role + 'Status');
    const textEl = $('#' + role + 'StatusText');
    let tone = '';
    let text = '';
    if (role === 'prompt' && !draft.enabled) {
      text = '未启用提示词模型';
    } else if (draft.loading) {
      tone = 'is-loading';
      text = '正在连接并加载模型…';
    } else if (draft.error) {
      tone = 'is-error';
      text = draft.error;
    } else if (draft.notice) {
      tone = draft.notice.tone === 'ok' ? 'is-ok' : draft.notice.tone === 'warn' ? 'is-warn' : '';
      text = draft.notice.text;
    } else if (!anyKey(draft)) {
      text = '未填写 API Key';
    } else if (draft.selectedModel) {
      tone = 'is-ok';
      text = `已加载 ${draft.models.length} 个模型 · 已选择 ${draft.selectedModel}`;
    } else {
      text = '已填写 API Key · 点击「加载模型」';
    }
    box.className = 'ms-status' + (tone ? ' ' + tone : '');
    textEl.textContent = text;
  }

  function renderCard(role) {
    const draft = currentModal(role);
    if (!draft) return;
    const promptRole = role === 'prompt';
    const modal = state.modal;
    const card = $('#' + role + 'Card');
    const body = $('#' + role + 'Body');
    const locked = !!draft.loading || !!(modal && modal.saving);
    const promptOff = promptRole && !draft.enabled;
    const customPreset = draft.preset === 'proxy';

    const presetsWrap = $('#' + role + 'Presets');
    presetsWrap.innerHTML = providerPresetsFor(role).map(preset => {
      const active = preset.id === draft.preset;
      return `<button class="ms-preset-chip${active ? ' is-active' : ''}${preset.custom ? ' is-custom' : ''}" type="button" data-preset="${escapeHTML(preset.id)}" aria-pressed="${active}" ${locked || promptOff ? 'disabled' : ''}>${escapeHTML(preset.label)}</button>`;
    }).join('');
    $('#' + role + 'ProtocolField').hidden = !customPreset;
    $('#' + role + 'ProxyNameField').hidden = !customPreset;
    const proxyNameInput = $('#' + role + 'ProxyNameInput');
    proxyNameInput.value = draft.proxyName || '';
    proxyNameInput.disabled = locked || promptOff || !customPreset;

    if (promptRole) {
      card.classList.toggle('is-off', !draft.enabled);
      body.inert = !draft.enabled;
      const enabledCheck = $('#promptEnabledCheck');
      enabledCheck.checked = draft.enabled;
      enabledCheck.disabled = !!(modal && modal.saving);
      $('#promptSwitchText').textContent = draft.enabled ? '启用' : '停用';
      const badge = $('#promptBadge');
      badge.textContent = draft.enabled ? '可选' : '未启用';
      badge.classList.toggle('ms-badge-optional', draft.enabled);
      badge.classList.toggle('ms-badge-off', !draft.enabled);
    }
    const select = $('#' + role + 'ModelSelect');
    if (draft.models.length) {
      select.innerHTML = draft.models.map(model => `<option value="${escapeHTML(model.id)}">${escapeHTML(model.id)}</option>`).join('');
      select.value = draft.selectedModel || '';
    } else {
      const placeholder = draft.loading ? '正在加载模型…'
        : anyKey(draft) ? '尚未加载 · 点击右上角「加载模型」'
        : '先填写 API Key，再加载模型';
      select.innerHTML = `<option value="">${placeholder}</option>`;
      select.value = '';
    }
    select.disabled = locked || (promptRole && !draft.enabled);

    const loadBtn = $('#' + role + 'LoadBtn');
    loadBtn.classList.toggle('is-loading', draft.loading);
    loadBtn.disabled = locked || (promptRole && !draft.enabled);
    $('#' + role + 'LoadText').textContent = draft.loading ? '加载中…' : (draft.models.length && !draft.modelsFromPreset ? '重新加载' : '加载模型');

    const selected = draft.models.find(model => model.id === draft.selectedModel) || null;
    const hint = $('#' + role + 'ModelHint');
    hint.textContent = selected
      ? [selected.name && selected.name !== selected.id ? selected.name : '', selected.id, ...(selected.caps || [])].filter(Boolean).join(' · ')
      : '';

    const keyInput = $('#' + role + 'ApiKeyInput');
    keyInput.value = draft.apiKey;
    keyInput.type = draft.showKey ? 'text' : 'password';
    keyInput.placeholder = draft.hasKey ? '已安全保存 · 输入新 Key 可替换' : '粘贴 API Key';
    keyInput.disabled = locked || (promptRole && !draft.enabled);
    const toggleKeyBtn = $('#' + role + 'ToggleKeyBtn');
    toggleKeyBtn.disabled = locked || (promptRole && !draft.enabled);
    toggleKeyBtn.setAttribute('aria-pressed', String(draft.showKey));
    $('#' + role + 'ToggleKeyText').textContent = draft.showKey ? '隐藏' : '显示';
    $('#' + role + 'KeyHint').textContent = draft.hasKey
      ? '已安全保存；留空将继续使用原 Key。点「显示」可查看已保存的 Key。'
      : '密钥经 Windows 系统加密保存，页面不会回显已保存的 Key。';

    const baseInput = $('#' + role + 'BaseUrlInput');
    baseInput.value = draft.baseUrl;
    baseInput.readOnly = !customPreset;
    baseInput.disabled = locked || (promptRole && !draft.enabled);

    const protocolSelect = $('#' + role + 'ProtocolSelect');
    protocolSelect.innerHTML = ROLE_PROTOCOLS[role].map(item => `<option value="${escapeHTML(item.value)}">${escapeHTML(item.label)}</option>`).join('');
    protocolSelect.value = draft.protocol;
    protocolSelect.disabled = locked || (promptRole && !draft.enabled);

    const advancedToggle = $('#' + role + 'AdvancedToggle');
    advancedToggle.setAttribute('aria-expanded', String(draft.advancedOpen));
    $('#' + role + 'AdvancedPanel').hidden = !draft.advancedOpen;
    advancedToggle.disabled = locked || (promptRole && !draft.enabled);
    $('#' + role + 'AdvancedSummary').textContent = promptRole ? '手动填写模型 ID' : '手动填写模型 ID · 支持改图';

    const manualInput = $('#' + role + 'ManualInput');
    manualInput.value = draft.manualId;
    manualInput.disabled = locked || (promptRole && !draft.enabled);
    $('#' + role + 'ManualAddBtn').disabled = locked || (promptRole && !draft.enabled);
    if (role === 'image') {
      const editCheck = $('#imageManualEditCheck');
      editCheck.checked = draft.manualSupportsEdit;
      editCheck.disabled = locked;
    }
    renderCardStatus(role);
  }

  function updateSaveButtonState() {
    const modal = state.modal;
    if (!modal) return;
    const busy = !!modal.saving || modal.image.loading || (modal.prompt.enabled && modal.prompt.loading);
    $('#saveConfigBtn').disabled = busy;
    $('#saveConfigText').textContent = modal.saving ? '保存中…' : '保存并使用';
    $('#cancelConfigBtn').disabled = !!modal.saving;
  }

  function renderModelSettings() {
    if (!state.modal) return;
    renderCard('image');
    renderCard('prompt');
    $('#msGlobalError').hidden = !state.modal.globalError;
    $('#msGlobalErrorText').textContent = state.modal.globalError || '';
    updateSaveButtonState();
  }

  function openApiModal(options = {}) {
    if (isBusy()) return;
    if (state.aboutOpen) closeAboutModal();
    const imageProfile = mainProfile();
    const promptProfile = state.profiles.find(profile => profile.id === state.assistantProfileId)
      || state.profiles.find(profile => profile.role === 'prompt') || null;
    const imageDraft = draftFromProfile('image', imageProfile);
    const promptDraft = draftFromProfile('prompt', promptProfile);
    state.modal = { image: imageDraft, prompt: promptDraft, saving: false, globalError: '' };
    state.modalOpen = true;
    $('#apiModal').classList.add('open');
    $('#apiModal').setAttribute('aria-hidden', 'false');
    renderModelSettings();
    setTimeout(() => {
      if (!state.modalOpen) return;
      const target = options && options.focusRole === 'prompt' ? $('#promptApiKeyInput') : $('.ms-modal');
      if (target) target.focus({ preventScroll: true });
    }, 70);
  }

  function closeApiModal() {
    if (state.modal && state.modal.saving) return;
    state.modalOpen = false;
    state.modal = null;
    $('#apiModal').classList.remove('open');
    $('#apiModal').setAttribute('aria-hidden', 'true');
    if (document.activeElement && $('#apiModal').contains(document.activeElement)) document.activeElement.blur();
    $('#openApiBtn').focus({ preventScroll: true });
  }

  function cancelApiModal() {
    closeApiModal();
  }

  async function loadModels(role) {
    const modal = state.modal;
    if (!modal) return;
    const draft = modal[role];
    if (!draft || draft.loading || modal.saving) return;
    if (role === 'prompt' && !draft.enabled) return;
    if (!String(draft.baseUrl || '').trim()) {
      draft.error = '请先填写请求地址 Base URL。';
      draft.notice = null;
      renderCard(role);
      $('#' + role + 'BaseUrlInput').focus();
      return;
    }
    if (!anyKey(draft)) {
      draft.error = '请先填写 API Key，再加载模型。';
      draft.notice = null;
      renderCard(role);
      $('#' + role + 'ApiKeyInput').focus();
      return;
    }
    draft.loading = true;
    draft.error = null;
    draft.notice = null;
    const seq = (Number(draft.requestSeq) || 0) + 1;
    draft.requestSeq = seq;
    renderCard(role);
    updateSaveButtonState();
    try {
      const result = await api.testConnection({
        profileId: draft.sourceId || undefined,
        role,
        protocol: draft.protocol,
        baseUrl: String(draft.baseUrl || '').trim(),
        apiKey: String(draft.apiKey || '').trim() || undefined
      });
      if (state.modal !== modal || modal[role] !== draft || draft.requestSeq !== seq) return;
      draft.loading = false;
      const models = Array.isArray(result && result.models) ? result.models : [];
      if (models.length) {
        draft.models = models;
        draft.modelsFromPreset = false;
        if (!draft.selectedModel || !models.some(model => model.id === draft.selectedModel)) {
          draft.selectedModel = preferredModelId(models);
        }
        draft.notice = { tone: 'ok', text: `连接正常 · 已加载 ${models.length} 个模型` };
        showToast(role === 'image' ? `连接正常，已加载 ${models.length} 个图片模型。` : `连接正常，已加载 ${models.length} 个提示词模型。`);
      } else if (draft.modelsFromPreset && draft.models.length) {
        // Many relays do not implement /models. Keep the curated preset list usable.
        draft.notice = { tone: 'warn', text: '接口没有返回模型列表，继续使用预设模型；也可以手动添加模型 ID。' };
      } else {
        draft.models = [];
        draft.selectedModel = null;
        draft.modelsFromPreset = false;
        draft.notice = {
          tone: 'warn',
          text: role === 'image'
            ? '连接正常，但没有可用的生图模型。可在「高级设置」中手动填写模型 ID。'
            : '连接正常，但没有可用的文本模型。可在「高级设置」中手动填写模型 ID。'
        };
      }
      renderCard(role);
      updateSaveButtonState();
    } catch (error) {
      if (state.modal !== modal || modal[role] !== draft || draft.requestSeq !== seq) return;
      draft.loading = false;
      draft.error = (error && error.message) || '加载模型失败，请稍后重试。';
      renderCard(role);
      updateSaveButtonState();
    }
  }

  async function addManualModel(role) {
    const modal = state.modal;
    if (!modal) return;
    const draft = modal[role];
    if (!draft || draft.loading || modal.saving) return;
    if (role === 'prompt' && !draft.enabled) return;
    const input = $('#' + role + 'ManualInput');
    const id = input.value.trim();
    if (!id) {
      showToast('请输入要添加的模型 ID。');
      input.focus();
      return;
    }
    try {
      const payload = { protocol: draft.protocol, id, role };
      if (role === 'image') payload.supportsEdit = $('#imageManualEditCheck').checked;
      const model = await api.describeManualModel(payload);
      if (state.modal !== modal || modal[role] !== draft) return;
      const existing = draft.models.findIndex(item => item.id === model.id);
      if (existing >= 0) draft.models[existing] = model; else draft.models.push(model);
      draft.models.sort((a, b) => (Number(b.recommended) - Number(a.recommended)) || String(a.id).localeCompare(String(b.id)));
      draft.selectedModel = model.id;
      draft.modelsFromPreset = false;
      draft.manualId = '';
      draft.error = null;
      draft.notice = { tone: 'ok', text: `已手动添加模型：${model.id}` };
      renderCard(role);
      showToast(`已添加模型：${model.id}`);
    } catch (error) {
      if (state.modal !== modal || modal[role] !== draft) return;
      draft.error = (error && error.message) || '无法添加该模型，请检查模型 ID。';
      draft.notice = null;
      renderCard(role);
    }
  }

  async function saveModelSettings() {
    const modal = state.modal;
    if (!modal || modal.saving) return;
    if (modal.image.loading || (modal.prompt.enabled && modal.prompt.loading)) {
      showToast('模型还在加载，请稍候。');
      return;
    }
    modal.globalError = '';
    const imageDraft = modal.image;
    const promptDraft = modal.prompt;
    imageDraft.error = null;
    promptDraft.error = null;

    if (!anyKey(imageDraft)) {
      imageDraft.error = '请先填写图片模型的 API Key。';
      imageDraft.notice = null;
      renderModelSettings();
      $('#imageApiKeyInput').focus();
      return;
    }
    if (!imageDraft.selectedModel || !imageDraft.models.some(model => model.id === imageDraft.selectedModel)) {
      imageDraft.error = '请先点击「加载模型」并选择一个图片模型。';
      imageDraft.notice = null;
      renderModelSettings();
      return;
    }

    let promptActive = !!promptDraft.enabled;
    if (promptActive) {
      const keyReady = anyKey(promptDraft);
      if (!keyReady && !promptDraft.selectedModel && !promptDraft.models.length) {
        promptActive = false;
      } else if (!keyReady) {
        promptDraft.error = '请填写提示词模型的 API Key，或关闭「启用」开关。';
        promptDraft.notice = null;
        renderModelSettings();
        $('#promptApiKeyInput').focus();
        return;
      } else if (!promptDraft.selectedModel || !promptDraft.models.some(model => model.id === promptDraft.selectedModel)) {
        promptDraft.error = '请先为提示词模型加载并选择一个模型，或关闭「启用」开关。';
        promptDraft.notice = null;
        renderModelSettings();
        return;
      }
    }

    const toSlot = draft => ({
      preset: draft.preset,
      name: draft.preset === 'proxy' ? (String(draft.proxyName || '').trim().slice(0, 40) || undefined) : undefined,
      protocol: draft.protocol,
      baseUrl: String(draft.baseUrl || '').trim(),
      models: draft.models,
      selectedModel: draft.selectedModel,
      apiKey: String(draft.apiKey || '').trim() || undefined,
      reuseFromProfileId: draft.hasKey && draft.sourceId ? draft.sourceId : undefined
    });
    const payload = { image: toSlot(imageDraft) };
    if (promptActive) payload.prompt = toSlot(promptDraft);

    modal.saving = true;
    renderModelSettings();
    try {
      const data = await api.saveModelSettings(payload);
      if (state.modal !== modal) return;
      modal.saving = false;
      applyBackendState(data);
      closeApiModal();
      renderAll();
      showToast(promptActive
        ? `已保存：图片模型 ${imageDraft.selectedModel}，提示词模型 ${promptDraft.selectedModel}。`
        : `已保存：图片模型 ${imageDraft.selectedModel}。`);
    } catch (error) {
      if (state.modal !== modal) return;
      modal.saving = false;
      modal.globalError = (error && error.message) || '保存模型设置失败，请稍后重试。';
      renderModelSettings();
    }
  }

  /* ============================================================
     About / author
     ============================================================ */
  function openAbout() {
    if (state.modalOpen) return;
    state.aboutOpen = true;
    $('#aboutVersion').textContent = state.app ? state.app.version : '1.0.0';
    $('#aboutDataDir').textContent = state.app ? state.app.dataDir : '—';
    $('#aboutModal').classList.add('open');
    $('#aboutModal').setAttribute('aria-hidden', 'false');
    renderUpdateCard();
    refreshUpdateState();
    setTimeout(() => { if (state.aboutOpen) $('.about-modal').focus({ preventScroll: true }); }, 70);
  }

  function closeAboutModal() {
    state.aboutOpen = false;
    $('#aboutModal').classList.remove('open');
    $('#aboutModal').setAttribute('aria-hidden', 'true');
    if (document.activeElement && $('#aboutModal').contains(document.activeElement)) document.activeElement.blur();
    $('#helpBtn').focus({ preventScroll: true });
  }

  async function openDataFolder() {
    try {
      await api.openDataFolder();
      showToast('已打开本地图库文件夹。');
    } catch (error) {
      showToast((error && error.message) || '无法打开本地图库文件夹。');
    }
  }

  /* ============================================================
     GitHub Releases updates
     ============================================================ */
  function formatBytes(value) {
    const number = Number(value) || 0;
    if (number <= 0) return '0 B';
    if (number >= 1024 * 1024 * 1024) return `${(number / (1024 * 1024 * 1024)).toFixed(1)} GB`;
    if (number >= 1024 * 1024) return `${(number / (1024 * 1024)).toFixed(1)} MB`;
    if (number >= 1024) return `${Math.round(number / 1024)} KB`;
    return `${Math.round(number)} B`;
  }

  async function refreshUpdateState() {
    try {
      const next = await api.updateGetState();
      if (next) handleUpdateStatus(next, { quiet: true });
    } catch { /* the About card just keeps its current state */ }
  }

  function handleUpdateStatus(next, options = {}) {
    if (!next || typeof next !== 'object') return;
    const previous = state.update;
    state.update = next;
    const hasUpdate = ['available', 'downloading', 'downloaded'].includes(next.status);
    const helpBtn = $('#helpBtn');
    if (helpBtn) {
      if (hasUpdate) helpBtn.classList.add('has-update');
      else if (next.status === 'up-to-date') helpBtn.classList.remove('has-update');
    }
    if (hasUpdate && !options.quiet && !state.aboutOpen) {
      const previousHad = previous && ['available', 'downloading', 'downloaded'].includes(previous.status);
      if (!previousHad && next.version) showToast('发现新版本，打开右上角「关于」即可升级。');
    }
    if (state.aboutOpen) renderUpdateCard();
  }

  function renderUpdateCard() {
    const card = $('#updateCard');
    if (!card) return;
    const update = state.update || { status: 'idle', currentVersion: state.app ? state.app.version : '' };
    const status = update.status || 'idle';
    card.dataset.status = status;
    const checkBtn = $('#updateCheckBtn');
    const statusText = $('#updateStatusText');
    const versionPill = $('#updateVersion');
    const progress = $('#updateProgress');
    const bar = $('#updateProgressBar');
    const meta = $('#updateDownloadMeta');
    const percentEl = $('#updatePercent');
    const bytesEl = $('#updateBytes');
    const notes = $('#updateNotes');
    const installBtn = $('#updateInstallBtn');
    const autoCheck = $('#updateAutoCheck');
    if (autoCheck) autoCheck.checked = state.autoCheckUpdates !== false;

    let text = '通过 GitHub Releases 检查新版本';
    let checkLabel = '检查更新';
    let checkDisabled = false;
    let showVersion = false;
    let showProgress = false;
    let percent = 0;
    let showMeta = false;
    let notesText = '';
    let showInstall = false;
    let installLabel = '下载并安装';
    let installDisabled = false;

    if (status === 'checking') {
      text = '正在检查更新…';
      checkLabel = '检查中…';
      checkDisabled = true;
    } else if (status === 'up-to-date') {
      text = '已是最新版本';
      checkLabel = '重新检查';
    } else if (status === 'available') {
      text = '发现新版本';
      checkDisabled = true;
      showVersion = true;
      notesText = update.releaseNotes || '';
      showInstall = true;
    } else if (status === 'downloading') {
      text = '正在下载新版本…';
      checkDisabled = true;
      showVersion = true;
      showProgress = true;
      percent = Math.max(0, Math.min(100, Number(update.progress && update.progress.percent) || 0));
      showMeta = true;
      notesText = update.releaseNotes || '';
      showInstall = true;
      installLabel = '正在下载…';
      installDisabled = true;
    } else if (status === 'downloaded') {
      text = '新版本已下载，重启后自动安装';
      checkDisabled = true;
      showVersion = true;
      showProgress = true;
      percent = 100;
      notesText = update.releaseNotes || '';
      showInstall = true;
      installLabel = '重启并安装';
    } else if (status === 'error') {
      text = update.error || '检查更新失败，请稍后重试。';
      checkLabel = '重试';
    } else if (status === 'unsupported') {
      text = update.reason === 'dev'
        ? '开发模式不检查更新；安装版会通过 GitHub Releases 自动检查。'
        : '当前版本不检查更新。';
      checkLabel = '不可用';
      checkDisabled = true;
    }

    statusText.textContent = text;
    versionPill.hidden = !showVersion || !update.version;
    versionPill.textContent = update.version ? `v${update.version}` : '';
    checkBtn.textContent = checkLabel;
    checkBtn.disabled = checkDisabled;
    progress.hidden = !showProgress;
    bar.style.width = `${showProgress ? percent : 0}%`;
    meta.hidden = !showMeta;
    percentEl.textContent = `${percent}%`;
    const transferred = update.progress && update.progress.transferred;
    const total = update.progress && update.progress.total;
    bytesEl.textContent = showMeta && total ? `${formatBytes(transferred)} / ${formatBytes(total)}` : '';
    notes.hidden = !notesText;
    notes.textContent = notesText;
    installBtn.hidden = !showInstall;
    installBtn.textContent = installLabel;
    installBtn.disabled = installDisabled;
  }

  async function checkForUpdatesManually() {
    const update = state.update || {};
    if (['checking', 'available', 'downloading', 'downloaded'].includes(update.status)) return;
    if (update.status === 'unsupported') return;
    state.update = { ...update, status: 'checking', error: null };
    if (state.aboutOpen) renderUpdateCard();
    try {
      const next = await api.updateCheck();
      if (next) handleUpdateStatus(next, { quiet: true });
    } catch (error) {
      const previous = state.update || {};
      state.update = { ...previous, status: 'error', error: (error && error.message) || '检查更新失败，请稍后重试。' };
      if (state.aboutOpen) renderUpdateCard();
    }
  }

  async function handleUpdateInstallClick() {
    const update = state.update;
    if (!update) return;
    if (update.status === 'downloaded') {
      try {
        await api.updateInstall();
      } catch (error) {
        showToast((error && error.message) || '无法重启并安装更新。');
      }
      return;
    }
    if (update.status === 'available' || (update.status === 'error' && update.version)) {
      try {
        const next = await api.updateDownload();
        if (next) handleUpdateStatus(next, { quiet: true });
      } catch (error) {
        state.update = { ...update, status: 'error', error: (error && error.message) || '下载更新失败，请重试。' };
        if (state.aboutOpen) renderUpdateCard();
      }
    }
  }

  async function toggleAutoCheckUpdates(enabled) {
    try {
      const result = await api.setAutoCheckUpdates(enabled);
      state.autoCheckUpdates = result && typeof result.autoCheckUpdates === 'boolean' ? result.autoCheckUpdates : !!enabled;
    } catch (error) {
      state.autoCheckUpdates = !enabled;
      showToast((error && error.message) || '设置保存失败，请重试。');
    }
    if (state.aboutOpen) renderUpdateCard();
  }

  /* ============================================================
     Events
     ============================================================ */
  function trapFocus(event, root) {
    if (event.key !== 'Tab') return;
    const focusable = $$('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]', root)
      .filter(el => el.offsetParent !== null && !el.closest('[hidden]'));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === root || !root.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function applyEmptySample(rawIndex) {
    if (isBusy()) return;
    const index = Number(rawIndex);
    if (!Number.isInteger(index) || index < 0) return;
    const card = $$('#emptyLayer .es-sample')[index];
    if (!card) return;
    const sampleText = card.querySelector('.es-sample-prompt');
    const prompt = sampleText ? sampleText.textContent.trim() : '';
    if (!prompt) return;
    const input = $('#promptInput');
    if (!input) return;
    state.promptDraft = prompt;
    state.refineUndo = null;
    input.value = prompt;
    input.scrollTop = 0;
    updatePromptCount();
    updateRefineUndoUI();
    input.focus({ preventScroll: true });
    try { input.setSelectionRange(prompt.length, prompt.length); } catch { /* ignore */ }
    showToast('已填入示例提示词，可以继续修改后生成。');
  }

  function bindEvents() {
    $('#openApiBtn').addEventListener('click', () => openApiModal());
    $('#emptyApiBtn').addEventListener('click', () => openApiModal());
    $('#emptyPickBtn').addEventListener('click', pickSource);
    $('#emptyLayer').addEventListener('click', event => {
      const sample = event.target.closest('[data-empty-sample]');
      if (sample && event.currentTarget.contains(sample)) applyEmptySample(sample.dataset.emptySample);
    });
    $('#modelCard').addEventListener('click', () => { if (!mainModel() && !isBusy()) openApiModal(mainProfile() ? mainProfile().id : undefined); });
    $('#modelSelect').addEventListener('change', event => handleModelChange(event.target.value));
    $('#promptInput').addEventListener('input', event => { state.promptDraft = event.target.value; updatePromptCount(); updateRefineUndoUI(); });
    $('#enhanceBtn').addEventListener('click', openPromptLab);
    $('#undoEnhanceBtn').addEventListener('click', () => {
      if (isBusy() || !state.refineUndo) return;
      const previous = state.refineUndo.before;
      state.refineUndo = null;
      state.promptDraft = previous;
      $('#promptInput').value = previous;
      updatePromptCount();
      updateRefineUndoUI();
      $('#promptInput').focus();
      showToast('已恢复润色前的提示词。');
    });
    $$('#promptLabModal [data-prompt-mode]').forEach(button => button.addEventListener('click', () => setPromptLabMode(button.dataset.promptMode)));
    $('#promptLabCloseBtn').addEventListener('click', () => closePromptLab());
    $('#promptLabCancelBtn').addEventListener('click', () => closePromptLab());
    $$('#promptLabModal [data-promptlab-close]').forEach(el => el.addEventListener('click', () => closePromptLab()));
    $('#promptLabRetryBtn').addEventListener('click', () => startPromptLabRequest());
    $('#promptLabApplyBtn').addEventListener('click', () => applyPromptLab('replace'));
    $('#promptLabAppendBtn').addEventListener('click', () => applyPromptLab('append'));
    $('#promptLabInstruction').addEventListener('input', event => updatePromptLabInstruction(event.target.value));
    $('#promptLabInstruction').addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (state.promptLab && !state.promptLab.loading) startPromptLabRequest();
    });
    $('#promptLabReply').addEventListener('input', event => updatePromptLabReply(event.target.value));
    $('#promptLabReply').addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      submitPromptLabReply();
    });
    $('#promptLabReplyBtn').addEventListener('click', submitPromptLabReply);
    $('#promptLabSkipQuestionsBtn').addEventListener('click', () => startPromptLabRequest('skip'));
    $('#promptLabThinking').addEventListener('change', event => {
      const lab = state.promptLab;
      if (!lab) return;
      const value = event.target.value;
      if (!PROMPT_THINKING_LEVELS.includes(value)) return;
      lab.thinking = value;
      try { localStorage.setItem(PROMPT_THINKING_STORAGE_KEY, value); } catch { /* ignore */ }
      renderPromptLab();
    });
    $('#promptLabBaseToggle').addEventListener('click', togglePromptLabBase);
    $('#promptLabBaseTabs').addEventListener('click', event => {
      const button = event.target.closest('[data-base-stage]');
      if (!button || !event.currentTarget.contains(button)) return;
      selectPromptBaseStage(button.dataset.baseStage);
    });
    $('#promptLabBaseEditor').addEventListener('input', event => updatePromptBaseDraft(event.target.value));
    $('#promptLabBaseSaveBtn').addEventListener('click', () => { void savePromptBaseDraft(); });
    $('#promptLabBaseResetBtn').addEventListener('click', () => { void resetPromptBase(); });
    $('#promptLabBaseUpgradeBtn').addEventListener('click', () => { void upgradePromptBase(); });
    $('#promptLabBaseUpgradeAllBtn').addEventListener('click', () => { void upgradeAllPromptBase(); });
    $('#changeSourceBtn').addEventListener('click', pickSource);
    $('#addSourceBtn').addEventListener('click', pickSource);
    $('#resetSourceBtn').addEventListener('click', () => resetSource(true));
    $('#sourceList').addEventListener('click', event => {
      const button = event.target.closest('[data-source-action]');
      if (!button) return;
      const item = button.closest('[data-source-index]');
      if (!item) return;
      const index = Number(item.dataset.sourceIndex);
      if (!Number.isInteger(index)) return;
      const action = button.dataset.sourceAction;
      if (action === 'up') moveSource(index, -1);
      else if (action === 'down') moveSource(index, 1);
      else if (action === 'remove') removeSource(index);
    });
    $('#generateBtn').addEventListener('click', generate);
    $('#continueBtn').addEventListener('click', continueEdit);
    $('#downloadBtn').addEventListener('click', exportCurrent);
    $('#compareBtn').addEventListener('click', () => {
      if (isBusy()) return;
      const record = activeRecord();
      const recordSource = recordSources(record)[0];
      if (!record || !recordSource || !recordSource.file) return;
      state.compare = !state.compare;
      renderStage();
    });
    $('#stageErrorClose').addEventListener('click', clearStageError);
    $('#helpBtn').addEventListener('click', openAbout);

    $$('#ratioRow .ratio-btn:not(#ratioCustomBtn)').forEach(button => button.addEventListener('click', () => {
      if (isBusy()) return;
      state.params.customRatio = false;
      state.params.ratio = button.dataset.ratio;
      renderParams();
    }));
    $('#ratioCustomBtn').addEventListener('click', () => {
      if (isBusy()) return;
      const p = state.params;
      if (!p.customRatio) {
        const parts = String(p.ratio || '').split(':').map(Number);
        if (parts.length === 2 && Number.isInteger(parts[0]) && Number.isInteger(parts[1]) && parts[0] > 0 && parts[1] > 0) {
          p.customRatioW = parts[0];
          p.customRatioH = parts[1];
        }
        p.customRatio = true;
        p.ratio = normalizeCustomRatio(p.customRatioW, p.customRatioH) || p.ratio;
      }
      renderParams();
      const widthInput = $('#customRatioW');
      if (widthInput) { widthInput.focus(); widthInput.select(); }
    });
    ['customRatioW', 'customRatioH'].forEach(id => {
      const input = $('#' + id);
      input.addEventListener('input', () => {
        if (isBusy()) return;
        if (applyCustomRatioFromInputs()) {
          $('#paramsSummary').textContent = `${state.params.ratio}${state.params.resolution ? ' · ' + state.params.resolution : ''} · ${state.params.count} 张`;
        }
      });
      input.addEventListener('change', () => {
        if (isBusy()) return;
        applyCustomRatioFromInputs();
        renderParams();
      });
    });
    $$('#resolutionSeg button').forEach(button => button.addEventListener('click', () => {
      if (isBusy()) return;
      state.params.resolution = button.dataset.resolution;
      renderParams();
    }));
    $('#countMinus').addEventListener('click', () => {
      if (isBusy()) return;
      const max = Math.max(1, effectiveCaps().maxCount || 4);
      state.params.count = Math.max(1, Math.min(max, state.params.count - 1));
      renderParams();
      updateBusyUi();
    });
    $('#countPlus').addEventListener('click', () => {
      if (isBusy()) return;
      const max = Math.max(1, effectiveCaps().maxCount || 4);
      state.params.count = Math.min(max, state.params.count + 1);
      renderParams();
      updateBusyUi();
    });
    $('#advancedToggle').addEventListener('click', () => {
      if (isBusy()) return;
      const expanded = $('#advancedToggle').getAttribute('aria-expanded') === 'true';
      $('#advancedToggle').setAttribute('aria-expanded', String(!expanded));
      $('#advancedPanel').hidden = expanded;
    });
    $('#advancedFields').addEventListener('change', event => {
      const target = event.target;
      if (target.dataset.adv === 'quality') { state.params.quality = target.value; }
      if (target.dataset.adv === 'format') { state.params.format = target.value; }
      updateAdvancedSummary(effectiveCaps());
    });
    $('#advancedFields').addEventListener('input', event => {
      const target = event.target;
      if (target.dataset.adv !== 'seed') return;
      const digits = target.value.replace(/\D/g, '').slice(0, 10);
      if (target.value !== digits) target.value = digits;
      state.params.seed = digits;
      updateAdvancedSummary(effectiveCaps());
    });
    $('#viewTabCreate').addEventListener('click', () => setView('create'));
    $('#viewTabGallery').addEventListener('click', () => setView('gallery'));
    $('#versionPrevBtn').addEventListener('click', () => switchVersion(-1));
    $('#versionNextBtn').addEventListener('click', () => switchVersion(1));

    $('#galleryGroupList').addEventListener('click', event => {
      const actionBtn = event.target.closest('[data-group-action]');
      if (actionBtn) {
        const groupId = actionBtn.dataset.groupId;
        if (actionBtn.dataset.groupAction === 'rename') renameGroupDialog(groupId);
        else if (actionBtn.dataset.groupAction === 'delete') deleteGroupDialog(groupId);
        return;
      }
      const button = event.target.closest('[data-gallery-group]');
      if (!button) return;
      state.galleryGroupId = button.dataset.galleryGroup;
      state.gallerySelected = [];
      renderGallery();
    });
    $('#galleryGrid').addEventListener('click', event => {
      const check = event.target.closest('[data-gallery-select]');
      if (check) {
        event.preventDefault();
        event.stopPropagation();
        toggleGallerySelection(check.dataset.gallerySelect);
        return;
      }
      const card = event.target.closest('[data-record-id]');
      if (card) openRecordFromGallery(card.dataset.recordId);
    });
    $('#galleryGrid').addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (!event.target.classList || !event.target.classList.contains('gallery-card')) return;
      event.preventDefault();
      openRecordFromGallery(event.target.dataset.recordId);
    });
    $('#gallerySearchInput').addEventListener('input', event => {
      state.gallerySearch = event.target.value;
      state.gallerySelected = [];
      renderGallery();
    });
    $('#galleryNewGroupBtn').addEventListener('click', createGroupDialog);
    $('#gallerySelectAllBtn').addEventListener('click', selectAllGalleryVisible);
    $('#galleryMoveBtn').addEventListener('click', moveSelectedRecordsDialog);
    $('#galleryDeleteSelectedBtn').addEventListener('click', deleteSelectedRecordsDialog);
    $('#galleryEmptyBackBtn').addEventListener('click', () => setView('create'));

    $('#galleryGrid').addEventListener('dragstart', event => {
      const card = event.target.closest ? event.target.closest('.gallery-card') : null;
      if (!card) return;
      const id = card.dataset.recordId;
      const ids = state.gallerySelected.includes(id) && state.gallerySelected.length ? state.gallerySelected.slice() : [id];
      try {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', JSON.stringify({ recordIds: ids }));
      } catch { /* ignore */ }
    });
    $('#galleryGroupList').addEventListener('dragover', event => {
      const button = event.target.closest('[data-gallery-group]');
      if (!button) return;
      const key = button.dataset.galleryGroup;
      if (key === 'all') return;
      event.preventDefault();
      try { event.dataTransfer.dropEffect = 'move'; } catch { /* ignore */ }
      $$('#galleryGroupList .gallery-nav-item').forEach(item => item.classList.remove('is-drop'));
      const item = button.closest('.gallery-nav-item');
      if (item) item.classList.add('is-drop');
    });
    $('#galleryGroupList').addEventListener('dragleave', event => {
      const item = event.target.closest('.gallery-nav-item');
      if (item && (!event.relatedTarget || !item.contains(event.relatedTarget))) item.classList.remove('is-drop');
    });
    $('#galleryGroupList').addEventListener('drop', event => {
      const button = event.target.closest('[data-gallery-group]');
      if (!button) return;
      const key = button.dataset.galleryGroup;
      event.preventDefault();
      $$('#galleryGroupList .gallery-nav-item').forEach(item => item.classList.remove('is-drop'));
      if (key === 'all') return;
      let ids = [];
      try {
        const payload = JSON.parse(event.dataTransfer.getData('text/plain'));
        if (Array.isArray(payload.recordIds)) ids = payload.recordIds;
      } catch { /* ignore */ }
      if (!ids.length) return;
      moveRecordsToGroup(ids, key === 'unassigned' ? null : key);
    });
    $('#galleryGrid').addEventListener('dragend', () => {
      $$('#galleryGroupList .gallery-nav-item').forEach(item => item.classList.remove('is-drop'));
    });

    $('#gdCancelBtn').addEventListener('click', () => hideGalleryDialog(null));
    $('#gdCloseBtn').addEventListener('click', () => hideGalleryDialog(null));
    $$('#galleryDialog [data-gd-close]').forEach(el => el.addEventListener('click', () => hideGalleryDialog(null)));
    $('#gdConfirmBtn').addEventListener('click', submitGalleryDialog);
    $('#gdBody').addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target && event.target.tagName === 'INPUT') {
        event.preventDefault();
        submitGalleryDialog();
      }
    });
    $('#gdBody').addEventListener('change', event => {
      if (event.target && event.target.type === 'radio') {
        $$('#gdBody .gd-choice').forEach(label => label.classList.toggle('is-checked', !!label.querySelector('input:checked')));
      }
    });

    $('#closeApiBtn').addEventListener('click', cancelApiModal);
    $$('#apiModal [data-modal-close]').forEach(el => el.addEventListener('click', cancelApiModal));
    $('#cancelConfigBtn').addEventListener('click', cancelApiModal);
    $('#saveConfigBtn').addEventListener('click', saveModelSettings);

    function bindRoleEvents(role) {
      $('#' + role + 'LoadBtn').addEventListener('click', () => loadModels(role));
      $('#' + role + 'ModelSelect').addEventListener('change', event => {
        const draft = currentModal(role);
        if (!draft) return;
        draft.selectedModel = event.target.value || null;
        draft.error = null;
        if (draft.notice && draft.notice.tone === 'warn') draft.notice = null;
        renderCard(role);
      });
      $('#' + role + 'ToggleKeyBtn').addEventListener('click', async () => {
        const draft = currentModal(role);
        if (!draft) return;
        const button = $('#' + role + 'ToggleKeyBtn');
        const willShow = !draft.showKey;
        if (willShow && !String(draft.apiKey || '').trim() && draft.hasKey) {
          if (!draft.sourceId) {
            draft.error = '找不到已保存的 API Key，请重新填写。';
            renderCard(role);
            return;
          }
          button.disabled = true;
          try {
            const revealed = await api.revealApiKey(draft.sourceId);
            if (currentModal(role) !== draft) return;
            const key = String((revealed && revealed.apiKey) || '');
            if (!key) throw new Error('找不到已保存的 API Key，请重新填写。');
            draft.apiKey = key;
            draft.showKey = true;
            draft.error = null;
            renderCard(role);
          } catch (error) {
            if (currentModal(role) !== draft) return;
            draft.error = (error && error.message) || '无法读取已保存的 API Key，请重新填写。';
            draft.showKey = false;
            renderCard(role);
          }
          return;
        }
        draft.showKey = willShow;
        const input = $('#' + role + 'ApiKeyInput');
        input.type = draft.showKey ? 'text' : 'password';
        $('#' + role + 'ToggleKeyText').textContent = draft.showKey ? '隐藏' : '显示';
        button.setAttribute('aria-pressed', String(draft.showKey));
      });
      $('#' + role + 'ApiKeyInput').addEventListener('input', event => {
        const draft = currentModal(role);
        if (!draft) return;
        draft.apiKey = event.target.value;
        draft.error = null;
        if (draft.notice && draft.notice.tone !== 'ok') draft.notice = null;
        clearGlobalError();
        renderCardStatus(role);
      });
      $('#' + role + 'BaseUrlInput').addEventListener('input', event => {
        const draft = currentModal(role);
        if (!draft) return;
        draft.baseUrl = event.target.value;
        draft.error = null;
        draft.notice = null;
        clearGlobalError();
        renderCardStatus(role);
      });
      $('#' + role + 'ProtocolSelect').addEventListener('change', event => changeProtocol(role, event.target.value));
      $('#' + role + 'AdvancedToggle').addEventListener('click', () => {
        const draft = currentModal(role);
        if (!draft) return;
        draft.advancedOpen = !draft.advancedOpen;
        renderCard(role);
      });
      $('#' + role + 'ManualInput').addEventListener('input', event => {
        const draft = currentModal(role);
        if (draft) draft.manualId = event.target.value;
      });
      $('#' + role + 'ManualInput').addEventListener('keydown', event => {
        if (event.key === 'Enter') { event.preventDefault(); addManualModel(role); }
      });
      $('#' + role + 'ManualAddBtn').addEventListener('click', () => addManualModel(role));
      if (role === 'image') {
        $('#' + role + 'ManualEditCheck').addEventListener('change', event => {
          const draft = currentModal(role);
          if (draft) draft.manualSupportsEdit = event.target.checked;
        });
      }
      [$('#' + role + 'BaseUrlInput'), $('#' + role + 'ApiKeyInput')].forEach(input => input.addEventListener('keydown', event => {
        if (event.key === 'Enter') { event.preventDefault(); loadModels(role); }
      }));
      $('#' + role + 'Presets').addEventListener('click', event => {
        const chip = event.target.closest('[data-preset]');
        if (chip && !chip.disabled) selectPreset(role, chip.dataset.preset);
      });
      $('#' + role + 'ProxyNameInput').addEventListener('input', event => {
        const draft = currentModal(role);
        if (draft) draft.proxyName = event.target.value.slice(0, 40);
      });
    }
    bindRoleEvents('image');
    bindRoleEvents('prompt');
    $('#promptEnabledCheck').addEventListener('change', event => {
      const modal = state.modal;
      if (!modal) return;
      modal.prompt.enabled = event.target.checked;
      modal.globalError = '';
      renderModelSettings();
    });

    $('#closeAboutBtn').addEventListener('click', closeAboutModal);
    $('#aboutCloseBtn').addEventListener('click', closeAboutModal);
    $$('#aboutModal [data-about-close]').forEach(el => el.addEventListener('click', closeAboutModal));
    $('#aboutOpenFolderBtn').addEventListener('click', openDataFolder);
    $('#updateCheckBtn').addEventListener('click', checkForUpdatesManually);
    $('#updateInstallBtn').addEventListener('click', handleUpdateInstallClick);
    $('#updateAutoCheck').addEventListener('change', event => toggleAutoCheckUpdates(event.target.checked));

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        if (state.promptLab) { event.preventDefault(); closePromptLab(); }
        else if (galleryDialogActive) { event.preventDefault(); hideGalleryDialog(null); }
        else if (state.aboutOpen) { event.preventDefault(); closeAboutModal(); }
        else if (state.modalOpen) { event.preventDefault(); cancelApiModal(); }
        return;
      }
      if (state.promptLab) {
        if (event.key === 'Tab') trapFocus(event, $('.promptlab-modal'));
        return;
      }
      if (galleryDialogActive) {
        if (event.key === 'Tab') trapFocus(event, $('.gd-box'));
        return;
      }
      if (state.aboutOpen) {
        if (event.key === 'Tab') trapFocus(event, $('.about-modal'));
        return;
      }
      if (state.modalOpen) {
        if (event.key === 'Tab') trapFocus(event, $('.api-modal'));
        return;
      }
      if (state.view === 'create' && (event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        generate();
      }
    });

    api.onProgress(progress => {
      if (!state.generating) return;
      state.progress.done = Math.max(0, Number(progress && progress.done) || 0);
      state.progress.total = Math.max(1, Number(progress && progress.total) || state.progress.total || 1);
      state.progress.segmentStartedAt = Date.now();
      updateLoaderSubText();
      updateFooterCount();
    });
    api.onPromptAgentEvent(payload => handlePromptAgentEvent(payload));
    api.onUpdateStatus(status => handleUpdateStatus(status));
  }

  async function boot() {
    try {
      const data = await api.getState();
      try {
        const presets = await api.getProviderPresets();
        if (Array.isArray(presets)) state.providerPresets = presets;
      } catch { /* presets are additive; the manual settings still work */ }
      try {
        const agentPrompts = await api.getAgentPrompts();
        if (Array.isArray(agentPrompts)) state.agentPrompts = agentPrompts;
      } catch { /* base prompt editing is optional for polishing */ }
      applyBackendState(data, { resetPrompt: true });
      renderAll();
      renderView();
      api.updateGetState().then(status => {
        if (status) handleUpdateStatus(status, { quiet: true });
      }).catch(() => {});
    } catch (error) {
      $('#stageTitle').textContent = '无法载入应用数据';
      $('#stageDesc').textContent = (error && error.message) || '请重新启动应用再试。';
      $('#emptyLayer').hidden = true;
      showStageError((error && error.message) || '请重新启动应用再试。', '应用启动时遇到问题');
    }
  }

  bindEvents();
  boot();
})();
