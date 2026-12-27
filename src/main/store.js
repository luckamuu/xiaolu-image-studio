'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { safeStorage, nativeImage } = require('electron');
const { normalizeModel, sanitizeModels, validateBaseUrl } = require('./capabilities');
const { UserError } = require('./providers/common');
const { collectReferencedAssets, collectRemovedAssetCandidates, findOrphanAssetNames, isManagedAssetName } = require('./asset-gc');
const { AGENT_PROMPT_IDS, getDefaultAgentPrompts, normalizeAgentPromptText } = require('./prompt-modes');

const PROVIDER_LABEL = { openai: 'OpenAI', gemini: 'Google Gemini', anthropic: 'Anthropic Claude' };
const PROVIDER_BASE = {
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com',
  anthropic: 'https://api.anthropic.com'
};
const DEEPSEEK_BASE = 'https://api.deepseek.com';
const PRESET_LABEL = {
  openai: 'OpenAI', gemini: 'Google Gemini', anthropic: 'Anthropic Claude',
  deepseek: 'DeepSeek', proxy: '自定义代理'
};
const PRESET_PROTOCOL = { openai: 'openai', gemini: 'gemini', anthropic: 'anthropic', deepseek: 'openai' };

function inferPreset(protocol, baseUrl) {
  let host = '';
  try { host = new URL(String(baseUrl || '')).hostname.toLowerCase(); } catch { /* ignore */ }
  if (protocol === 'openai' && host === 'api.openai.com') return 'openai';
  if (protocol === 'openai' && (host === 'api.deepseek.com' || host.endsWith('.deepseek.com'))) return 'deepseek';
  if (protocol === 'gemini' && host === 'generativelanguage.googleapis.com') return 'gemini';
  if (protocol === 'anthropic' && host === 'api.anthropic.com') return 'anthropic';
  return 'proxy';
}

function sanitizePreset(value, protocol, baseUrl) {
  const preset = String(value || '');
  if (preset === 'proxy') return preset;
  if (PRESET_PROTOCOL[preset] && PRESET_PROTOCOL[preset] === protocol) return preset;
  return inferPreset(protocol, baseUrl);
}

const MIME_BY_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const EXT_BY_MIME = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const SAFE_NAME_RE = /^[A-Za-z0-9._-]{1,140}$/;

function nowIso() { return new Date().toISOString(); }
function padSeq(seq) { return String(seq).padStart(2, '0'); }
function extOf(name) { return String(name || '').split('.').pop().toLowerCase(); }
function mimeFromName(name) { return MIME_BY_EXT[extOf(name)] || 'application/octet-stream'; }
function safeName(name) { return typeof name === 'string' && SAFE_NAME_RE.test(name) && path.basename(name) === name; }

/** Detect an image format by magic bytes; never trust a filename alone. */
function detectImageMime(buffer) {
  if (!buffer || typeof buffer.length !== 'number' || buffer.length < 12) return null;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
      buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a) return 'image/png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function writeJsonAtomic(file, value) {
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function readJsonSafe(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    try { fs.copyFileSync(file, `${file}.corrupt-${Date.now()}`); } catch { /* best effort */ }
    return fallback;
  }
}

function defaultProfile(id, name, protocol, options = {}) {
  const stamp = nowIso();
  const baseUrl = options.baseUrl || PROVIDER_BASE[protocol];
  const preset = sanitizePreset(options.preset, protocol, baseUrl);
  const role = options.role || (protocol === 'anthropic' ? 'prompt' : 'image');
  return {
    id, name: name || PRESET_LABEL[preset] || PROVIDER_LABEL[protocol], protocol, preset, role, baseUrl, apiKeyEnc: null,
    models: [], selectedModel: null, createdAt: stamp, updatedAt: stamp
  };
}

function createDefaultSettings() {
  const image = defaultProfile('image-main', 'Google Gemini', 'gemini', { preset: 'gemini', role: 'image' });
  const prompt = defaultProfile('prompt-main', 'DeepSeek', 'openai', { preset: 'deepseek', role: 'prompt', baseUrl: DEEPSEEK_BASE });
  return {
    version: 2,
    mainProfileId: image.id,
    assistantProfileId: prompt.id,
    profiles: [image, prompt],
    autoCheckUpdates: true,
    createdAt: nowIso()
  };
}

class Store {
  constructor(baseDir) {
    this.baseDir = baseDir;
    this.assetsDir = path.join(baseDir, 'assets');
    this.settingsFile = path.join(baseDir, 'settings.json');
    this.libraryFile = path.join(baseDir, 'library.json');
    this.agentPromptsFile = path.join(baseDir, 'agent-prompts.json');
    this.settings = null;
    this.library = null;
    this.agentPromptOverrides = {};
  }

  init() {
    fs.mkdirSync(this.baseDir, { recursive: true });
    fs.mkdirSync(this.assetsDir, { recursive: true });

    let settings = readJsonSafe(this.settingsFile, null);
    if (!settings || !Array.isArray(settings.profiles)) settings = createDefaultSettings();
    this.settings = settings;

    const loadedLibrary = readJsonSafe(this.libraryFile, null);
    const libraryWasValid = !!(loadedLibrary && Array.isArray(loadedLibrary.records));
    this.library = libraryWasValid ? loadedLibrary : { version: 1, nextSeq: 1, records: [], groups: [] };
    if (!Number.isFinite(Number(this.library.nextSeq)) || Number(this.library.nextSeq) < 1) this.library.nextSeq = 1;
    this.library.records = this.library.records.filter(record => record && record.id && record.file);
    this.library.records.sort((a, b) => Number(a.seq) - Number(b.seq));

    this.normalizeSettings();
    this.normalizeLibrary();
    this.saveSettings();
    this.saveLibrary();
    this.loadAgentPromptOverrides();
    // Only sweep when library.json was actually loaded. A missing/corrupt
    // library falls back to an empty list above, and treating that as "no
    // references" would delete every image on disk.
    if (libraryWasValid) this.cleanupOrphanAssets();
  }

  normalizeSettings() {
    const s = this.settings;
    if (typeof s.autoCheckUpdates !== 'boolean') s.autoCheckUpdates = true;
    s.profiles = Array.isArray(s.profiles) ? s.profiles : [];
    // Drop incomplete profiles, repair names / URLs / cached model lists.
    const repaired = [];
    const seen = new Set();
    for (const raw of s.profiles) {
      if (!raw || typeof raw !== 'object') continue;
      if (!['openai', 'gemini', 'anthropic'].includes(raw.protocol)) continue;
      const id = String(raw.id || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      let baseUrl = PROVIDER_BASE[raw.protocol];
      try { baseUrl = validateBaseUrl(raw.baseUrl || baseUrl); } catch { /* keep default on corrupt state */ }
      const protocol = raw.protocol;
      const role = raw.role === 'prompt' ? 'prompt' : (raw.role === 'image' ? 'image' : (protocol === 'anthropic' ? 'prompt' : 'image'));
      const preset = sanitizePreset(raw.preset, protocol, baseUrl);
      const models = sanitizeModels(protocol, raw.models || [], role);
      const selectedModel = models.some(m => m.id === raw.selectedModel) ? raw.selectedModel : (models[0]?.id || null);
      repaired.push({
        id, role, protocol, preset,
        name: String(raw.name || PRESET_LABEL[preset] || PROVIDER_LABEL[protocol]).trim().slice(0, 60) || PROVIDER_LABEL[protocol],
        baseUrl,
        apiKeyEnc: typeof raw.apiKeyEnc === 'string' && raw.apiKeyEnc ? raw.apiKeyEnc : null,
        models, selectedModel,
        createdAt: raw.createdAt || nowIso(), updatedAt: raw.updatedAt || nowIso()
      });
    }
    if (!repaired.length) {
      this.settings = createDefaultSettings();
      return;
    }
    s.profiles = repaired;
    s.version = 2;
    if (!s.profiles.some(p => p.id === s.mainProfileId && p.role === 'image')) {
      s.mainProfileId = (s.profiles.find(p => p.role === 'image') || s.profiles[0]).id;
    }
    if (!s.profiles.some(p => p.id === s.assistantProfileId && p.role === 'prompt')) {
      s.assistantProfileId = (s.profiles.find(p => p.role === 'prompt') || {}).id || null;
    }
  }

  normalizeLibrary() {
    const groups = [];
    const seen = new Set();
    const rawGroups = Array.isArray(this.library.groups) ? this.library.groups : [];
    for (const raw of rawGroups) {
      if (!raw || typeof raw !== 'object') continue;
      const id = String(raw.id || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const name = String(raw.name || '').trim().slice(0, 40) || '未命名分组';
      groups.push({
        id, name,
        auto: raw.auto === true,
        createdAt: raw.createdAt || nowIso(),
        updatedAt: raw.updatedAt || raw.createdAt || nowIso()
      });
    }
    this.library.groups = groups;
    const groupIds = new Set(groups.map(group => group.id));
    for (const record of this.library.records) {
      if (record.groupId && !groupIds.has(record.groupId)) record.groupId = null;
      if (record.groupId === undefined) record.groupId = null;
    }
    this.compactSequences();
  }

  /**
   * Keep the visible work/version numbers contiguous (1..N).
   * Deleting all works therefore makes the next generated work "作品 01" / v1 again.
   * Stored references to a kept parent record get their "vN · title" label refreshed too.
   */
  compactSequences() {
    const records = this.library.records;
    records.forEach((record, index) => {
      const seq = index + 1;
      const wasAutoTitle = /^作品 \d+$/.test(String(record.title || ''));
      record.seq = seq;
      if (wasAutoTitle) record.title = `作品 ${padSeq(seq)}`;
    });
    this.library.nextSeq = records.length + 1;
    const byId = new Map(records.map(record => [record.id, record]));
    const refreshSource = source => {
      if (!source || source.kind !== 'record' || !source.recordId) return;
      const parent = byId.get(source.recordId);
      if (parent) source.name = `v${parent.seq} · ${parent.title}`;
    };
    for (const record of records) {
      if (Array.isArray(record.sources)) record.sources.forEach(refreshSource);
      if (record.source) refreshSource(record.source);
    }
  }

  saveSettings() { writeJsonAtomic(this.settingsFile, this.settings); }
  saveLibrary() { writeJsonAtomic(this.libraryFile, this.library); }

  loadAgentPromptOverrides() {
    this.agentPromptOverrides = {};
    const raw = readJsonSafe(this.agentPromptsFile, null);
    const source = raw && raw.overrides && typeof raw.overrides === 'object' ? raw.overrides : null;
    if (!source) return;
    for (const id of AGENT_PROMPT_IDS) {
      const value = source[id];
      if (typeof value !== 'string') continue;
      let text;
      try { text = normalizeAgentPromptText(value); } catch { continue; }
      if (text) this.agentPromptOverrides[id] = text;
    }
  }

  saveAgentPromptOverrides() {
    writeJsonAtomic(this.agentPromptsFile, { version: 1, overrides: this.agentPromptOverrides });
  }

  getAgentPrompts() {
    const defaults = getDefaultAgentPrompts();
    return AGENT_PROMPT_IDS.map(id => ({
      id,
      text: this.agentPromptOverrides[id] || defaults[id],
      defaultText: defaults[id],
      customized: Object.prototype.hasOwnProperty.call(this.agentPromptOverrides, id)
    }));
  }

  saveAgentPrompt(stage, rawText) {
    if (!AGENT_PROMPT_IDS.includes(stage)) throw new UserError('未知的基准提示词。');
    const text = normalizeAgentPromptText(rawText);
    const defaults = getDefaultAgentPrompts();
    if (text === defaults[stage].replace(/\r\n?/g, '\n').trim()) delete this.agentPromptOverrides[stage];
    else this.agentPromptOverrides[stage] = text;
    this.saveAgentPromptOverrides();
    return this.getAgentPrompts();
  }

  resetAgentPrompt(stage) {
    if (!AGENT_PROMPT_IDS.includes(stage)) throw new UserError('未知的基准提示词。');
    delete this.agentPromptOverrides[stage];
    this.saveAgentPromptOverrides();
    return this.getAgentPrompts();
  }

  getRawProfile(profileId) { return this.settings.profiles.find(p => p.id === profileId) || null; }
  getRawRecord(recordId) { return this.library.records.find(r => r.id === recordId) || null; }

  getPublicState() {
    return {
      mainProfileId: this.settings.mainProfileId,
      assistantProfileId: this.settings.assistantProfileId,
      profiles: this.settings.profiles.map(p => ({
        id: p.id, name: p.name, protocol: p.protocol, preset: p.preset, role: p.role, baseUrl: p.baseUrl,
        models: p.models, selectedModel: p.selectedModel, hasKey: !!p.apiKeyEnc, updatedAt: p.updatedAt
      })),
      records: this.library.records.map(r => ({ ...r })),
      groups: this.library.groups.map(group => ({ ...group })),
      nextSeq: this.library.nextSeq,
      autoCheckUpdates: this.settings.autoCheckUpdates !== false,
      dataDir: this.baseDir
    };
  }

  setAutoCheckUpdates(enabled) {
    this.settings.autoCheckUpdates = enabled !== false;
    this.saveSettings();
    return this.settings.autoCheckUpdates;
  }

  decryptKey(profileOrId) {
    const profile = typeof profileOrId === 'string' ? this.getRawProfile(profileOrId) : profileOrId;
    if (!profile || !profile.apiKeyEnc) throw new UserError('请先填写 API Key。');
    try {
      return safeStorage.decryptString(Buffer.from(profile.apiKeyEnc, 'base64'));
    } catch {
      throw new UserError('无法解密这个连接的 API Key，请在「模型设置」中重新填写并保存。');
    }
  }

  encryptKey(raw) {
    const normalized = String(raw == null ? '' : raw).trim();
    if (!normalized) throw new UserError('请填写 API Key。');
    if (!safeStorage.isEncryptionAvailable()) {
      throw new UserError('Windows 系统加密服务当前不可用，无法安全保存 API Key。请稍后重试。');
    }
    try {
      return safeStorage.encryptString(normalized).toString('base64');
    } catch {
      throw new UserError('加密 API Key 失败，请稍后重试。');
    }
  }

  resolveDraftKey(profileId, typedKey) {
    if (typeof typedKey === 'string' && typedKey.trim()) return typedKey.trim();
    const profile = profileId ? this.getRawProfile(profileId) : null;
    if (profile && profile.apiKeyEnc) return this.decryptKey(profile);
    throw new UserError('请先填写 API Key。');
  }

  saveProfile(draft) {
    if (!draft || typeof draft !== 'object') throw new UserError('连接信息不完整。');
    const protocol = draft.protocol;
    if (!['openai', 'gemini', 'anthropic'].includes(protocol)) throw new UserError('不支持的接口协议。');
    const profiles = this.settings.profiles;
    let index = -1;
    if (draft.id) index = profiles.findIndex(p => p.id === draft.id);
    if (index >= 0 && profiles[index].protocol !== protocol) {
      throw new UserError('已有连接的接口协议不能直接更改，请新建一个连接。');
    }
    const existing = index >= 0 ? profiles[index] : null;
    const role = draft.role === 'prompt' || draft.role === 'image'
      ? draft.role : (existing && existing.role ? existing.role : (protocol === 'anthropic' ? 'prompt' : 'image'));
    if (role === 'image' && protocol === 'anthropic') {
      throw new UserError('Anthropic Claude 官方接口不能生成图片，请为图片模型选择 OpenAI 兼容或 Gemini 接口。');
    }
    let id = index >= 0 ? profiles[index].id : '';
    if (!id) id = /^[A-Za-z0-9_-]{8,80}$/.test(String(draft.id || '')) ? draft.id : 'profile-' + crypto.randomUUID();
    if (index < 0 && profiles.some(p => p.id === id)) throw new UserError('连接 ID 已存在，请重试。');

    const baseUrl = validateBaseUrl(draft.baseUrl);
    const preset = sanitizePreset(draft.preset, protocol, baseUrl);
    const name = String(draft.name || PRESET_LABEL[preset] || PROVIDER_LABEL[protocol]).trim().slice(0, 60) || PROVIDER_LABEL[protocol];
    const models = sanitizeModels(protocol, draft.models, role);
    const selectedModel = models.some(m => m.id === draft.selectedModel) ? draft.selectedModel : (models[0]?.id || null);

    let apiKeyEnc = index >= 0 ? profiles[index].apiKeyEnc : null;
    const typedKey = typeof draft.apiKey === 'string' ? draft.apiKey.trim() : '';
    if (typedKey) apiKeyEnc = this.encryptKey(typedKey);
    if (!apiKeyEnc) throw new UserError('请填写 API Key 后再保存。');

    const stamp = nowIso();
    const profile = {
      id, role, protocol, preset, name, baseUrl, apiKeyEnc, models, selectedModel,
      createdAt: index >= 0 ? profiles[index].createdAt : stamp, updatedAt: stamp
    };
    if (index >= 0) profiles[index] = profile; else profiles.push(profile);
    if (role === 'prompt') this.settings.assistantProfileId = id;
    else this.settings.mainProfileId = id;
    this.saveSettings();
    return this.getPublicState();
  }

  /**
   * Save the simplified two-slot model settings (image + optional prompt
   * model). All other old connections are dropped, there is no connection
   * management in the UI any more.
   */
  saveSlots(payload) {
    if (!payload || typeof payload !== 'object') throw new UserError('模型设置不完整。');
    if (!payload.image || typeof payload.image !== 'object') throw new UserError('请先配置图片模型。');
    const image = this.buildSlotProfile(payload.image, 'image', 'image-main');
    const prompt = payload.prompt ? this.buildSlotProfile(payload.prompt, 'prompt', 'prompt-main') : null;
    this.settings.profiles = prompt ? [image, prompt] : [image];
    this.settings.mainProfileId = image.id;
    this.settings.assistantProfileId = prompt ? prompt.id : null;
    this.settings.version = 2;
    this.saveSettings();
    return this.getPublicState();
  }

  buildSlotProfile(raw, role, id) {
    if (!raw || typeof raw !== 'object') throw new UserError('模型设置不完整。');
    const label = role === 'image' ? '图片模型' : '提示词模型';
    const protocol = raw.protocol;
    const allowed = role === 'image' ? ['openai', 'gemini'] : ['openai', 'gemini', 'anthropic'];
    if (!allowed.includes(protocol)) throw new UserError(`${label}的接口协议不支持，请重新选择服务商。`);
    const baseUrl = validateBaseUrl(raw.baseUrl);
    const preset = sanitizePreset(raw.preset, protocol, baseUrl);
    const models = sanitizeModels(protocol, raw.models, role);
    const selectedModel = models.some(m => m.id === raw.selectedModel) ? raw.selectedModel : null;
    if (!selectedModel) throw new UserError(`请先为${label}加载并选择一个模型。`);

    let apiKeyEnc = null;
    const typedKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
    if (typedKey) {
      apiKeyEnc = this.encryptKey(typedKey);
    } else if (raw.reuseFromProfileId) {
      const old = this.getRawProfile(String(raw.reuseFromProfileId));
      // The UI clears sourceId/hasKey whenever the interface format changes;
      // Base URL editing alone keeps the same protocol and may reuse the key.
      if (old && old.apiKeyEnc && old.protocol === protocol) apiKeyEnc = old.apiKeyEnc;
    }
    if (!apiKeyEnc) throw new UserError(`请先填写${label}的 API Key。`);

    const stamp = nowIso();
    const existing = this.getRawProfile(id);
    const displayName = preset === 'proxy'
      ? (String(raw.name || '').replace(/\s+/g, ' ').trim().slice(0, 40) || PRESET_LABEL[preset] || PROVIDER_LABEL[protocol])
      : (PRESET_LABEL[preset] || PROVIDER_LABEL[protocol]);
    return {
      id, role, protocol, preset,
      name: displayName,
      baseUrl, apiKeyEnc, models, selectedModel,
      createdAt: existing && existing.createdAt ? existing.createdAt : stamp,
      updatedAt: stamp
    };
  }

  selectImageModel(modelId) {
    const profile = this.getRawProfile(this.settings.mainProfileId);
    if (!profile) throw new UserError('请先在「模型设置」中配置图片模型。');
    const model = (profile.models || []).find(item => item.id === modelId && item.kind === 'image');
    if (!model) throw new UserError('这个模型不在当前图片模型列表中，请重新打开「模型设置」加载模型。');
    if (profile.selectedModel !== modelId) {
      profile.selectedModel = modelId;
      profile.updatedAt = nowIso();
      this.saveSettings();
    }
    return this.getPublicState();
  }

  assetPath(file) {
    if (!safeName(file)) throw new UserError('图片资源名称无效。');
    const full = path.join(this.assetsDir, file);
    const resolved = path.resolve(full);
    if (!resolved.startsWith(path.resolve(this.assetsDir) + path.sep)) throw new UserError('图片资源路径无效。');
    return resolved;
  }

  createThumbnail(buffer) {
    try {
      const image = nativeImage.createFromBuffer(buffer);
      if (image.isEmpty()) return null;
      const size = image.getSize();
      if (!size.width || !size.height) return null;
      const width = Math.min(320, Math.max(1, size.width));
      const resized = image.resize({ width, quality: 'good' });
      const png = resized.toPNG();
      if (!png || !png.length) return null;
      const name = 'thumb-' + crypto.randomUUID() + '.png';
      fs.writeFileSync(path.join(this.assetsDir, name), png);
      return name;
    } catch {
      return null;
    }
  }

  storeImageBuffer(buffer, prefix) {
    const mime = detectImageMime(buffer);
    if (!mime) throw new UserError('返回的数据不是受支持的图片格式（PNG、JPG 或 WebP）。');
    const ext = EXT_BY_MIME[mime];
    const file = `${prefix}-${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(this.assetsDir, file), buffer);
    const thumbFile = this.createThumbnail(buffer);
    return { file, thumbFile, mime, ext, size: buffer.length };
  }

  importUpload(filePath, originalName) {
    if (!filePath) throw new UserError('没有选择图片。');
    let stat;
    try { stat = fs.statSync(filePath); } catch { throw new UserError('找不到所选的图片文件。'); }
    if (!stat.isFile()) throw new UserError('所选的不是图片文件。');
    if (stat.size > MAX_UPLOAD_BYTES) throw new UserError('图片超过 15 MB，请换一张更小的参考图。');
    if (stat.size < 12) throw new UserError('无法识别这张图片的格式，请选择 PNG、JPG 或 WebP。');
    const buffer = fs.readFileSync(filePath);
    const asset = this.storeImageBuffer(buffer, 'up');
    let baseName = String(originalName || path.basename(filePath) || '参考图').replace(/\.[^.]+$/, '').trim().slice(0, 100) || '参考图';
    return { file: asset.file, thumbFile: asset.thumbFile, mime: asset.mime, size: asset.size, name: baseName };
  }

  resolveSource(source) {
    if (!source) return null;
    if (source.kind === 'record') {
      const record = this.getRawRecord(source.recordId);
      if (!record) throw new UserError('找不到所选的生成结果。');
      const full = this.assetPath(record.file);
      if (!fs.existsSync(full)) throw new UserError('所选结果的图片文件已不在本地图库中。');
      const buffer = fs.readFileSync(full);
      if (buffer.length > MAX_UPLOAD_BYTES) throw new UserError('这张参考图超过 15 MB，请换一张更小的图片。');
      const mime = detectImageMime(buffer) || record.mime || mimeFromName(record.file);
      return { buffer, mime, name: `v${record.seq} · 作品 ${padSeq(record.seq)}`, recordId: record.id, file: record.file };
    }
    if (source.kind === 'upload') {
      const file = String(source.file || '');
      if (!safeName(file) || !file.startsWith('up-')) throw new UserError('参考图资源无效。');
      const full = this.assetPath(file);
      if (!fs.existsSync(full)) throw new UserError('找不到所选的参考图，请重新选择。');
      const buffer = fs.readFileSync(full);
      if (buffer.length > MAX_UPLOAD_BYTES) throw new UserError('参考图超过 15 MB，请换一张更小的图片。');
      const mime = detectImageMime(buffer);
      if (!mime) throw new UserError('无法识别参考图格式，请选择 PNG、JPG 或 WebP。');
      const name = String(source.name || '参考图').trim().slice(0, 100) || '参考图';
      const thumbFile = source.thumbFile && isManagedAssetName(source.thumbFile) && String(source.thumbFile).startsWith('thumb-')
        ? source.thumbFile : null;
      return { buffer, mime, name, recordId: null, file, thumbFile };
    }
    throw new UserError('参考图来源无效。');
  }

  addRecord({ prompt, profile, modelId, params, durationMs, asset, sourceInfo, sourcesInfo, batchId, groupId }) {
    const seq = Number(this.library.nextSeq) || 1;
    this.library.nextSeq = seq + 1;
    const id = 'rec-' + crypto.randomUUID();
    const infos = (Array.isArray(sourcesInfo) ? sourcesInfo : (sourceInfo ? [sourceInfo] : [])).filter(Boolean);
    const parentSource = infos.find(info => info.kind === 'record') || null;
    let finalGroupId = typeof groupId === 'string' && this.library.groups.some(group => group.id === groupId) ? groupId : null;
    if (!finalGroupId) {
      const stamp = nowIso();
      finalGroupId = 'grp-' + crypto.randomUUID();
      const rawName = String(prompt || '').replace(/\s+/g, ' ').trim();
      const name = rawName ? (rawName.length > 16 ? rawName.slice(0, 16) + '…' : rawName) : '未命名作品组';
      this.library.groups.push({ id: finalGroupId, name, auto: true, createdAt: stamp, updatedAt: stamp });
    }
    const record = {
      id, seq,
      groupId: finalGroupId,
      title: `作品 ${padSeq(seq)}`,
      prompt,
      profileId: profile.id,
      profileName: profile.name,
      protocol: profile.protocol,
      model: modelId,
      params: { ...params, count: 1 },
      requestedCount: params.count,
      createdAt: nowIso(),
      durationMs: Math.max(0, Math.round(durationMs || 0)),
      file: asset.file,
      thumbFile: asset.thumbFile || null,
      mime: asset.mime,
      ext: asset.ext,
      parentId: parentSource ? parentSource.recordId : null,
      source: infos.length ? { ...infos[0] } : null,
      sources: infos.length ? infos.map(info => ({ ...info })) : null,
      batchId: batchId || null
    };
    this.library.records.push(record);
    this.saveLibrary();
    return { ...record };
  }

  pruneEmptyAutoGroups() {
    const used = new Set(this.library.records.map(record => record.groupId).filter(Boolean));
    const before = this.library.groups.length;
    this.library.groups = this.library.groups.filter(group => !group.auto || used.has(group.id));
    return before !== this.library.groups.length;
  }

  createGroup(rawName) {
    const name = String(rawName == null ? '' : rawName).replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) throw new UserError('请输入分组名称。');
    const stamp = nowIso();
    const group = { id: 'grp-' + crypto.randomUUID(), name, auto: false, createdAt: stamp, updatedAt: stamp };
    this.library.groups.push(group);
    this.saveLibrary();
    return this.getPublicState();
  }

  renameGroup(id, rawName) {
    const group = this.library.groups.find(item => item.id === String(id || ''));
    if (!group) throw new UserError('找不到这个分组。');
    const name = String(rawName == null ? '' : rawName).replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) throw new UserError('请输入分组名称。');
    group.name = name;
    group.updatedAt = nowIso();
    this.saveLibrary();
    return this.getPublicState();
  }

  moveRecords(rawIds, rawGroupId) {
    const ids = new Set((Array.isArray(rawIds) ? rawIds : []).map(id => String(id || '')).filter(Boolean));
    if (!ids.size) throw new UserError('没有选择要移动的作品。');
    let target = null;
    if (rawGroupId != null && rawGroupId !== '') {
      if (!this.library.groups.some(group => group.id === rawGroupId)) throw new UserError('找不到目标分组。');
      target = rawGroupId;
    }
    let changed = 0;
    for (const record of this.library.records) {
      if (!ids.has(record.id)) continue;
      if ((record.groupId || null) !== target) { record.groupId = target; changed++; }
    }
    if (!changed) return this.getPublicState();
    this.pruneEmptyAutoGroups();
    this.saveLibrary();
    return this.getPublicState();
  }

  deleteRecords(rawIds) {
    const ids = new Set((Array.isArray(rawIds) ? rawIds : []).map(id => String(id || '')).filter(Boolean));
    if (!ids.size) throw new UserError('没有选择要删除的作品。');
    const removed = this.library.records.filter(record => ids.has(record.id));
    if (!removed.length) throw new UserError('找不到要删除的作品。');
    this.library.records = this.library.records.filter(record => !ids.has(record.id));
    this.compactSequences();
    this.pruneEmptyAutoGroups();
    this.saveLibrary();

    const referenced = collectReferencedAssets(this.library.records);
    const candidates = new Set();
    for (const record of removed) {
      for (const name of collectRemovedAssetCandidates(record)) candidates.add(name);
    }
    for (const name of candidates) {
      if (referenced.has(name)) continue;
      try { fs.rmSync(this.assetPath(name), { force: true }); } catch { /* best effort */ }
    }
    return this.getPublicState();
  }

  /**
   * Remove managed image/thumbnail/reference files that no library record
   * references (for example leftovers from older versions or abandoned
   * reference picks). Returns { removed, bytes }.
   */
  cleanupOrphanAssets() {
    let names;
    try { names = fs.readdirSync(this.assetsDir); } catch { return { removed: 0, bytes: 0 }; }
    const orphans = findOrphanAssetNames(names, this.library.records);
    let removed = 0;
    let bytes = 0;
    for (const name of orphans) {
      try {
        const full = this.assetPath(name);
        const stat = fs.statSync(full);
        if (!stat.isFile()) continue;
        fs.rmSync(full, { force: true });
        removed++;
        bytes += stat.size;
      } catch { /* best effort */ }
    }
    if (removed) console.log(`[assets] cleaned ${removed} orphan file(s), ${bytes} byte(s)`);
    return { removed, bytes };
  }

  deleteGroup(id, options = {}) {
    const group = this.library.groups.find(item => item.id === String(id || ''));
    if (!group) throw new UserError('找不到这个分组。');
    const memberIds = this.library.records.filter(record => record.groupId === group.id).map(record => record.id);
    if (options.deleteRecords === true) {
      this.library.groups = this.library.groups.filter(item => item.id !== group.id);
      if (memberIds.length) {
        this.deleteRecords(memberIds);
      } else {
        this.saveLibrary();
      }
    } else {
      for (const record of this.library.records) {
        if (record.groupId === group.id) record.groupId = null;
      }
      this.library.groups = this.library.groups.filter(item => item.id !== group.id);
      this.saveLibrary();
    }
    return this.getPublicState();
  }

  getRecordPublic(recordId) {
    const record = this.getRawRecord(recordId);
    if (!record) throw new UserError('找不到这条生成记录。');
    return { ...record };
  }

  copyRecordTo(recordId, destination) {
    const record = this.getRawRecord(recordId);
    if (!record) throw new UserError('找不到这条生成记录。');
    const source = this.assetPath(record.file);
    if (!fs.existsSync(source)) throw new UserError('记录对应的图片文件已不存在。');
    fs.copyFileSync(source, destination);
    return destination;
  }
}

module.exports = {
  Store, detectImageMime, mimeFromName, extOf, safeName, padSeq,
  PROVIDER_LABEL, PROVIDER_BASE, PRESET_LABEL, MAX_UPLOAD_BYTES,
  inferPreset, sanitizePreset
};
