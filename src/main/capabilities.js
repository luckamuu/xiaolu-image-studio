'use strict';

/**
 * Model capability inference and request-parameter normalisation.
 *
 * A model list from a provider tells us very little about image capabilities.
 * We therefore combine known model families with conservative defaults for
 * manually added / relay models. The renderer only renders controls that are
 * present in `model.capabilities`, and the main process re-sanitises every
 * generation request against these same capabilities before calling a provider.
 */

const ALL_RATIOS = ['1:1', '3:2', '2:3', '4:3', '16:9', '9:16'];
const MODEL_ID_RE = /^[\w.:/@+\-]{1,220}$/;

const QUALITY_LABEL = {
  auto: '自动', low: '低', medium: '中', high: '高', xhigh: '极高', max: '最高',
  standard: '标准', hd: '高清'
};

/** Preferred order for automatically chosen defaults. Lower comes first. */
function priorityFor(protocol, id) {
  const s = String(id || '').toLowerCase();
  if (protocol === 'openai') {
    if (s === 'gpt-image-1.5' || s.endsWith('/gpt-image-1.5')) return 10;
    if (s === 'gpt-image-2' || s.endsWith('/gpt-image-2')) return 11;
    if (s === 'gpt-image-1' || s.endsWith('/gpt-image-1')) return 12;
    if (s.includes('gpt-image-1-mini')) return 13;
    if (s.includes('gpt-image-2.6')) return 14;
    if (s.includes('gpt-image-2.5')) return 15;
    if (s.includes('chatgpt-image')) return 16;
    if (s.includes('dall-e-3')) return 30;
    if (s.includes('dall-e-2')) return 31;
    return 25;
  }
  if (protocol === 'gemini') {
    if (s === 'gemini-3-pro-image' || s.endsWith('/gemini-3-pro-image')) return 10;
    if (s.includes('gemini-3.1-flash-image')) return 11;
    if (s.includes('gemini-nano-banana-3')) return 12;
    if (s.includes('gemini-nano-banana-2.1')) return 13;
    if (s.includes('gemini-3-pro-image-preview')) return 14;
    if (s.includes('gemini-2.5-flash-image')) return 20;
    return 25;
  }
  if (protocol === 'anthropic') {
    if (s.includes('sonnet') && s.includes('latest')) return 10;
    if (s.includes('opus')) return 11;
    if (s.includes('sonnet')) return 12;
    if (s.includes('haiku')) return 20;
    return 25;
  }
  return 25;
}

function sortNormalizedModels(protocol, models) {
  return models.slice().sort((a, b) => (priorityFor(protocol, a.id) - priorityFor(protocol, b.id))
    || (Number(b.recommended) - Number(a.recommended))
    || a.id.localeCompare(b.id));
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function emptyCapabilities(kind = 'other') {
  return {
    kind,
    supportsEdit: false,
    vision: false,
    ratios: [],
    resolutions: [],
    qualities: [],
    formats: [],
    seed: false,
    maxCount: 1
  };
}

function options(values, labels = {}) {
  return values.map(value => ({ value, label: labels[value] || value }));
}

function manualImageCaps(protocol, supportsEdit) {
  if (protocol === 'gemini') {
    return {
      kind: 'image',
      capabilities: {
        kind: 'image', supportsEdit: !!supportsEdit, ratios: ALL_RATIOS.slice(),
        resolutions: ['1K', '2K', '4K'], qualities: [], formats: [],
        seed: true, maxCount: 4, family: 'manual-gemini'
      }
    };
  }
  return {
    kind: 'image',
    capabilities: {
      kind: 'image', supportsEdit: !!supportsEdit, ratios: ['1:1', '3:2', '2:3'],
      resolutions: [], qualities: [], formats: [],
      seed: false, maxCount: 4, family: 'manual-openai'
    }
  };
}

const OPENAI_TEXT_EXCLUDE_RE = /embed|embedding|tts|whisper|transcri|audio|realtime|moderation|dall-e|gpt-image|chatgpt-image|sora|veo|imagen|image|video|rerank|bge-/;

/** OpenAI-compatible chat / reasoning model ids (also exposed by relay Gemini endpoints). */
function isOpenAITextModelId(s) {
  if (OPENAI_TEXT_EXCLUDE_RE.test(s)) return false;
  return /gpt-3\.5|gpt-\d|gpt-oss|chatgpt|(?:^|[-_/])o\d+(?:[-_.]|$)|deepseek|claude|gemini|qwen|qwq|glm|chatglm|llama|mistral|mixtral|magistral|grok|kimi|moonshot|doubao|ernie|hunyuan|baichuan|stepfun|minimax|abab|command|sonar|phi-|gemma|codestral|devstral|nova|jamba|olmo|granite|internlm|cogito|pangu|chat|instruct|reasoner/.test(s);
}

/** Chat / reasoning models that can be used as a prompt-refinement model. */
function isTextModelId(protocol, id) {
  const s = String(id || '').toLowerCase();
  if (!s) return false;
  if (protocol === 'anthropic') return true;
  if (protocol === 'gemini') {
    if (/embed|embedding|aqa|tts|native-audio|audio|live|image|imagen|nano[-_ ]?banana|veo|robotics|video|rerank/.test(s)) return false;
    if (/gemini|gemma/.test(s)) return true;
    // Relays commonly expose OpenAI / DeepSeek / Claude chat models through
    // their Gemini-compatible model list; keep those selectable as prompt models.
    return isOpenAITextModelId(s);
  }
  if (protocol === 'openai') return isOpenAITextModelId(s);
  return false;
}

function inferFromId(protocol, id, manual = false, manualEdit = false, role = 'image') {
  const s = String(id || '').toLowerCase();
  const promptRole = role === 'prompt';

  if (protocol === 'anthropic') {
    return {
      kind: 'text',
      recommended: /sonnet|opus/.test(s) && !/haiku/.test(s),
      capabilities: { ...emptyCapabilities('text'), vision: true }
    };
  }

  // A manually entered prompt model is always treated as text, whatever its id.
  if (promptRole && manual) {
    return { kind: 'text', recommended: false, capabilities: emptyCapabilities('text') };
  }

  if (protocol === 'gemini') {
    const isImagen = /(^|\/)imagen(?:[-_.]|\d|$)/.test(s);
    const isGeminiImage = /gemini.*(?:image|nano[-_ ]?banana)/.test(s) || /nano[-_ ]?banana/.test(s);
    if (!isImagen && !isGeminiImage) {
      if (manual) return manualImageCaps('gemini', manualEdit);
      if (isTextModelId('gemini', s)) {
        return { kind: 'text', recommended: false, capabilities: { ...emptyCapabilities('text'), vision: true } };
      }
      return { kind: 'other', recommended: false, capabilities: emptyCapabilities('other') };
    }
    if (isImagen) {
      // The current official JavaScript SDK's `generateImages` path requires
      // Vertex/Enterprise. The Gemini Developer API (API-key mode used here)
      // does not support it, so Imagen models are not advertised for auto-use.
      // A user can still manually add an ID if their provider exposes it via
      // generateContent.
      if (manual) return manualImageCaps('gemini', manualEdit);
      return { kind: 'other', recommended: false, capabilities: emptyCapabilities('other') };
    }
    const lite = /flash-lite-image|2\.5-flash-image/.test(s);
    const resolutions = lite ? ['1K'] : ['1K', '2K', '4K'];
    const recommended = /gemini-3-pro-image(?!.*preview)|gemini-3\.1-flash-image|gemini-nano-banana-[23]/.test(s) && !/2\.5/.test(s);
    return {
      kind: 'image', recommended,
      capabilities: {
        kind: 'image', supportsEdit: true, ratios: ALL_RATIOS.slice(),
        resolutions, qualities: [], formats: [],
        seed: true, maxCount: 4, family: 'gemini-image'
      }
    };
  }

  if (protocol === 'openai') {
    const isDalle3 = /(^|\/)dall-e-3(?:$|-)/.test(s);
    const isDalle2 = /(^|\/)dall-e-2(?:$|-)/.test(s);
    const knownGpt = /(^|\/)(gpt-image|chatgpt-image)/.test(s);
    const imageish = /(gpt-image|chatgpt-image|dall-e|imagen|flux|stable-diffusion|sdxl|midjourney|recraft|ideogram|seedream|kolors|(?:^|[-_/])image(?:[-_/]|$)|image[-_]?(?:gen|generation|edit|model))/.test(s);

    if (!knownGpt && !isDalle3 && !isDalle2 && !imageish) {
      if (manual) return manualImageCaps('openai', manualEdit);
      if (isTextModelId('openai', s)) {
        const vision = /gpt-(?:4o|4\.1|4-turbo|[5-9]|\d{2,})|(?:^|[-_/])o[1-9](?:[-_.]|$)/.test(s);
        return { kind: 'text', recommended: false, capabilities: { ...emptyCapabilities('text'), vision } };
      }
      return { kind: 'other', recommended: false, capabilities: emptyCapabilities('other') };
    }
    if (isDalle3) {
      return {
        kind: 'image', recommended: false,
        capabilities: {
          kind: 'image', supportsEdit: false, ratios: ['1:1', '16:9', '9:16'],
          resolutions: [], qualities: options(['standard', 'hd'], QUALITY_LABEL), formats: [],
          seed: false, maxCount: 4, family: 'dalle3'
        }
      };
    }
    if (isDalle2) {
      return {
        kind: 'image', recommended: false,
        capabilities: {
          kind: 'image', supportsEdit: false, ratios: ['1:1'], resolutions: [],
          qualities: [], formats: [], seed: false, maxCount: 4, family: 'dalle2'
        }
      };
    }
    if (knownGpt) {
      const newer = /gpt-image-(?:2\.[56]|3)/.test(s);
      // GPT Image 2 family accepts flexible WIDTHxHEIGHT sizes (up to 4K); 2.5/2.6 additionally accept xhigh/max quality.
      const flexibleSizes = /gpt-image-(?:2(?:\.\d+)?|3)(?:-|$)/.test(s);
      const qualityValues = ['auto', 'low', 'medium', 'high'];
      if (newer) qualityValues.push('xhigh', 'max');
      const ratios = flexibleSizes ? ALL_RATIOS.slice() : ['1:1', '3:2', '2:3'];
      const recommended = /(^|\/)(gpt-image-1\.5|gpt-image-1|gpt-image-2|gpt-image-2\.[56]|chatgpt-image-latest)(?:$|-)/.test(s);
      return {
        kind: 'image', recommended,
        capabilities: {
          kind: 'image', supportsEdit: true, ratios,
          resolutions: flexibleSizes ? ['1K', '2K', '4K'] : [], qualities: options(qualityValues, QUALITY_LABEL),
          formats: options(['png', 'jpeg', 'webp'], { png: 'PNG', jpeg: 'JPEG', webp: 'WebP' }),
          seed: false, maxCount: 4, family: 'gpt-image'
        }
      };
    }
    // Image-like model on a relay: keep the parameter surface conservative.
    return manualImageCaps('openai', true);
  }

  return { kind: 'other', recommended: false, capabilities: emptyCapabilities('other') };
}

function friendlyModelName(protocol, id) {
  const raw = String(id || '');
  if (protocol === 'openai') {
    return raw
      .replace(/^chatgpt-image/i, 'ChatGPT Image')
      .replace(/^gpt-image/i, 'GPT Image')
      .replace(/^dall-e/i, 'DALL·E')
      .replace(/[-_]+/g, ' ')
      .replace(/\b([a-z])/g, (_, c) => c.toUpperCase())
      .replace(/\bMini\b/g, 'mini')
      .trim();
  }
  if (protocol === 'gemini') {
    if (/^gemini-/i.test(raw)) {
      const words = { pro: 'Pro', flash: 'Flash', image: 'Image', preview: 'Preview', lite: 'Lite', nano: 'Nano', banana: 'Banana', ultra: 'Ultra', latest: 'Latest' };
      return raw.split('-').map(part => words[part.toLowerCase()] || (/^\d/.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1))).join(' ');
    }
    if (/^imagen-/i.test(raw)) return raw.replace(/^imagen-?/i, 'Imagen ').replace(/-generate.*$/i, '').replace(/-/g, ' ');
    return raw;
  }
  if (protocol === 'anthropic') {
    if (/^claude-/i.test(raw)) {
      return raw.split('-').map((part, i) => {
        const l = part.toLowerCase();
        if (i === 0) return 'Claude';
        if (words(l)) return words(l);
        if (l === 'latest') return '· 最新版';
        if (/^\d/.test(part)) return part.replace(/(\d+)(\d)$/, '$1.$2');
        return part.charAt(0).toUpperCase() + part.slice(1);
      }).join(' ').replace(' · ', ' · ');
    }
  }
  return raw;
}

function words(w) {
  return ({ sonnet: 'Sonnet', opus: 'Opus', haiku: 'Haiku', fable: 'Fable', instant: 'Instant' })[w];
}

function summarizeCaps(caps) {
  if (caps.kind === 'text') return caps.vision ? ['文本', '读图', '优化提示词'] : ['文本', '优化提示词'];
  if (caps.kind !== 'image') return ['文本'];
  const labels = ['文生图'];
  labels.push(caps.supportsEdit ? '图片修改' : '仅文生图');
  if (caps.resolutions.length) labels.push('最高 ' + caps.resolutions[caps.resolutions.length - 1]);
  else if (caps.qualities.length) labels.push('多画质');
  return labels.slice(0, 3);
}

function tagsFor(model) {
  if (model.kind === 'text') {
    const tags = [{ label: '文本', tone: 'violet' }];
    if (model.capabilities && model.capabilities.vision) tags.push({ label: '读图', tone: 'violet' });
    tags.push({ label: '提示词', tone: 'green' });
    return tags;
  }
  if (model.kind !== 'image') return [{ label: '文本', tone: 'violet' }];
  const caps = model.capabilities;
  const tags = [
    { label: '生图', tone: 'blue' },
    caps.supportsEdit ? { label: '改图', tone: 'blue' } : { label: '仅生图', tone: '' }
  ];
  if (caps.resolutions.length) tags.push({ label: caps.resolutions[caps.resolutions.length - 1], tone: 'green' });
  else if (caps.qualities.length) tags.push({ label: '多画质', tone: 'green' });
  else if (caps.formats.length) tags.push({ label: '多格式', tone: 'green' });
  return tags.slice(0, 3);
}

/**
 * Normalise a single model description. Trusted server-side fields are
 * recomputed from the model id; renderer-supplied capabilities are never taken
 * as authoritative when saving a profile.
 */
function normalizeModel(protocol, raw, options = {}) {
  if (!['openai', 'gemini', 'anthropic'].includes(protocol)) throw new Error('不支持的接口协议');
  const rawId = String((raw && (raw.id || raw.name)) || '').trim();
  const id = rawId.replace(/^models\//, '');
  if (!MODEL_ID_RE.test(id)) throw new Error('模型 ID 格式不正确，只能包含字母、数字和 . _ - / : @ +');
  const manual = !!(raw.manual || raw.source === 'manual' || options.manual);
  const manualEdit = raw.manualEdit === true || raw.manualSupportsEdit === true || options.manualEdit === true;
  const role = options.role === 'prompt' || raw.role === 'prompt' ? 'prompt' : 'image';
  // For manually added models the user's "support editing" choice wins, even
  // for a known family where the public endpoint normally behaves differently.
  const inferred = inferFromId(protocol, id, manual, manualEdit, role);
  if (manual && inferred.kind === 'image') inferred.capabilities.supportsEdit = manualEdit;

  const nameCandidate = raw.name || raw.displayName;
  const generatedName = friendlyModelName(protocol, id);
  let name = id;
  if (nameCandidate && String(nameCandidate).trim() && String(nameCandidate).trim() !== id) {
    name = String(nameCandidate).trim().slice(0, 160);
  } else if (generatedName && generatedName !== id) {
    name = generatedName;
  }

  const model = {
    id,
    name,
    kind: inferred.kind,
    source: manual ? 'manual' : 'remote',
    recommended: !!inferred.recommended && !manual,
    capabilities: inferred.capabilities,
    caps: [],
    tags: []
  };
  if (manual) model.manualEdit = manualEdit;
  model.caps = summarizeCaps(model.capabilities);
  model.tags = tagsFor(model);
  return model;
}

function normalizeLoadedModels(protocol, rawModels, role) {
  const list = Array.isArray(rawModels) ? rawModels : [];
  const out = [];
  const seen = new Set();
  const promptRole = role === 'prompt' || (!role && protocol === 'anthropic');
  for (const raw of list.slice(0, 500)) {
    const rawId = raw && (raw.id || raw.name);
    if (!rawId) continue;
    const id = String(rawId).trim().replace(/^models\//, '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    let model;
    try { model = normalizeModel(protocol, raw, promptRole ? { role: 'prompt' } : undefined); } catch { continue; }
    if (model.kind === (promptRole ? 'text' : 'image')) out.push(model);
  }
  return sortNormalizedModels(protocol, out);
}

/** Rebuild the model list sent from the renderer before persisting it. */
function sanitizeModels(protocol, rawModels, role) {
  const list = Array.isArray(rawModels) ? rawModels : [];
  const out = [];
  const seen = new Set();
  const promptRole = role === 'prompt' || (!role && protocol === 'anthropic');
  for (const raw of list.slice(0, 200)) {
    if (!raw || typeof raw !== 'object') continue;
    const id = String(raw.id || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    let model;
    try {
      model = normalizeModel(protocol, {
        id,
        name: raw.name,
        displayName: raw.displayName,
        source: raw.source,
        manual: raw.source === 'manual' || raw.manual === true,
        manualEdit: raw.manualEdit === true,
        manualSupportsEdit: raw.manualSupportsEdit === true
      }, { role: promptRole ? 'prompt' : 'image' });
    } catch { continue; }
    if (model.kind === (promptRole ? 'text' : 'image')) out.push(model);
  }
  return sortNormalizedModels(protocol, out);
}

function defaultCapabilitiesForSettings() {
  return {
    kind: 'image', supportsEdit: true, ratios: ALL_RATIOS.slice(), resolutions: ['1K', '2K', '4K'],
    qualities: [], formats: [], seed: true, maxCount: 4
  };
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Accept a plain "width:height" ratio (1-999 per side) without changing its numbers. */
function normalizeRatio(raw) {
  const match = /^([1-9]\d{0,2}):([1-9]\d{0,2})$/.exec(String(raw == null ? '' : raw).trim());
  if (!match) return null;
  return `${match[1]}:${match[2]}`;
}

/** Always produces the exact parameter shape that will be sent to a provider. */
function sanitizeParams(model, raw = {}) {
  const caps = (model && model.capabilities) || {};
  if (!caps.kind || caps.kind === 'text') {
    return { ratio: null, resolution: null, count: 1, quality: null, format: null, seed: null };
  }
  const ratios = Array.isArray(caps.ratios) ? caps.ratios : [];
  const resolutions = Array.isArray(caps.resolutions) ? caps.resolutions : [];
  const qualities = Array.isArray(caps.qualities) ? caps.qualities : [];
  const formats = Array.isArray(caps.formats) ? caps.formats : [];

  const wantedRatio = String(raw.ratio || '');
  const customRatio = normalizeRatio(wantedRatio);
  const ratio = ratios.includes(wantedRatio) ? wantedRatio : (customRatio || (ratios.includes('1:1') ? '1:1' : (ratios[0] || null)));

  let resolution = null;
  if (resolutions.length) {
    const wanted = String(raw.resolution || '');
    resolution = resolutions.includes(wanted) ? wanted : (resolutions.includes('2K') ? '2K' : resolutions[0]);
  }

  let quality = null;
  if (qualities.length) {
    const values = qualities.map(q => q.value);
    const wanted = String(raw.quality || '');
    quality = values.includes(wanted) ? wanted : (values.includes('auto') ? 'auto' : values[0]);
  }

  let format = null;
  if (formats.length) {
    const values = formats.map(f => f.value);
    const wanted = String(raw.format || '').toLowerCase();
    format = values.includes(wanted) ? wanted : (values.includes('png') ? 'png' : values[0]);
  }

  let seed = null;
  if (caps.seed) {
    const text = String(raw.seed == null ? '' : raw.seed).trim();
    if (/^\d{1,10}$/.test(text)) seed = Number(text);
  }

  return {
    ratio,
    resolution,
    count: clampInt(raw.count, 1, Math.max(1, caps.maxCount || 4), 1),
    quality,
    format,
    seed
  };
}

function validateBaseUrl(raw) {
  const input = String(raw || '').trim();
  if (!input) throw new Error('请填写请求地址 Base URL');
  let url;
  try { url = new URL(input); } catch { throw new Error('请求地址格式不正确，请填写完整的 http:// 或 https:// 地址'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('请求地址只支持 http:// 或 https://');
  if (!url.hostname) throw new Error('请求地址缺少主机名');
  url.hash = '';
  url.search = '';
  return url.toString().replace(/\/+$/, '');
}

module.exports = {
  ALL_RATIOS, QUALITY_LABEL, MODEL_ID_RE,
  normalizeModel, normalizeLoadedModels, sanitizeModels, sanitizeParams,
  friendlyModelName, validateBaseUrl, defaultCapabilitiesForSettings,
  summarizeCaps, tagsFor, priorityFor, sortNormalizedModels, isTextModelId, normalizeRatio
};
