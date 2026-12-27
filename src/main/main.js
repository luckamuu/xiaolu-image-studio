'use strict';

// Logging must never take down the main process. If a parent launcher closes
// our stdout/stderr pipe early, console writes (for example Electron's
// safeStorage deprecation warning) can fail with EPIPE. Swallow stream errors
// instead of letting logging turn into an uncaught exception.
for (const stream of [process.stdout, process.stderr]) {
  if (stream && typeof stream.on === 'function') stream.on('error', () => {});
}

const { app, BrowserWindow, ipcMain, dialog, protocol, shell, Menu } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const providers = require('./providers');
const { createUpdateController } = require('./updater');
const { getProviderPresets } = require('./provider-presets');
const { friendlyError, UserError, sanitizeText } = require('./providers/common');
const { normalizeModel, sanitizeParams, validateBaseUrl } = require('./capabilities');
const { Store, safeName, mimeFromName, extOf, PROVIDER_LABEL, padSeq } = require('./store');
const { runPromptAgent: runPromptAgentCore, buildUpgradeInput, normalizeUpgradeResult } = require('./prompt-agent');
const { normalizeThinkingLevel } = require('./thinking');
const { AGENT_PROMPT_IDS, normalizeAgentPromptText } = require('./prompt-modes');

app.setName('小鹿绘境');
if (process.env.HUIJING_USER_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.HUIJING_USER_DATA_DIR));
}
const gotLock = app.requestSingleInstanceLock();

let mainWindow = null;
let store = null;
let generationBusy = false;
let activeRefine = null;
let activeAgent = null;
let updateController = null;
const MAX_SOURCE_IMAGES = 8;

function appInfo() {
  return {
    name: '小鹿绘境',
    version: app.getVersion(),
    author: '爆小鹿',
    authorHandle: '@爆小鹿',
    dataDir: store.baseDir,
    isPackaged: app.isPackaged
  };
}

function publicState() {
  return { app: appInfo(), ...store.getPublicState() };
}

/**
 * One-time copy of settings and the local library from the old 绘境 data
 * folder after the rename to 小鹿绘境. Originals are left untouched.
 */
function migrateLegacyProfileData() {
  if (process.env.HUIJING_USER_DATA_DIR) return;
  const newDir = app.getPath('userData');
  const legacyDir = path.join(app.getPath('appData'), '绘境');
  if (path.resolve(newDir) === path.resolve(legacyDir)) return;
  if (fs.existsSync(path.join(newDir, 'settings.json')) || !fs.existsSync(path.join(legacyDir, 'settings.json'))) return;
  try {
    fs.mkdirSync(newDir, { recursive: true });
    for (const name of ['settings.json', 'library.json']) {
      const source = path.join(legacyDir, name);
      if (fs.existsSync(source)) fs.copyFileSync(source, path.join(newDir, name));
    }
    const legacyAssets = path.join(legacyDir, 'assets');
    if (fs.existsSync(legacyAssets)) fs.cpSync(legacyAssets, path.join(newDir, 'assets'), { recursive: true, force: false, errorOnExist: false });
  } catch (error) {
    console.error('[migrate] could not copy legacy 绘境 data:', error && error.message ? error.message : error);
  }
}

function providerFailure(error, protocol, stage, apiKey) {
  return new UserError(friendlyError(error, protocol, stage, apiKey));
}

function registerIpc() {
  const handle = (channel, fn) => {
    ipcMain.handle(channel, async (event, ...args) => {
      try {
        return { ok: true, data: await fn(event, ...args) };
      } catch (error) {
        let message = error && typeof error.message === 'string' ? error.message : '操作失败，请稍后重试。';
        if (!(error && error.isUserError)) message = sanitizeText(message, '');
        console.error(`[IPC ${channel}] ${message}`);
        return { ok: false, error: { message } };
      }
    });
  };

  handle('app:getState', async () => publicState());
  handle('providers:getPresets', async () => getProviderPresets());

  handle('profiles:testConnection', async (_event, draft) => {
    if (!draft || typeof draft !== 'object') throw new UserError('连接信息不完整。');
    const protocol = draft.protocol;
    if (!['openai', 'gemini', 'anthropic'].includes(protocol)) throw new UserError('不支持的接口协议。');
    const role = draft.role === 'prompt' ? 'prompt' : 'image';
    if (role === 'image' && protocol === 'anthropic') {
      throw new UserError('图片模型只支持 OpenAI 兼容或 Gemini 接口。');
    }
    const baseUrl = validateBaseUrl(draft.baseUrl);
    const apiKey = store.resolveDraftKey(draft.profileId, draft.apiKey);
    try {
      return await providers.listModels(protocol, { baseUrl }, apiKey, role);
    } catch (error) {
      throw providerFailure(error, protocol, 'models', apiKey);
    }
  });

  handle('profiles:save', async (_event, draft) => store.saveProfile(draft));
  handle('settings:saveSlots', async (_event, payload) => store.saveSlots(payload));
  handle('settings:selectImageModel', async (_event, modelId) => store.selectImageModel(modelId));
  handle('settings:revealApiKey', async (_event, payload) => {
    const profileId = payload && typeof payload.profileId === 'string' ? payload.profileId : '';
    const profile = profileId ? store.getRawProfile(profileId) : null;
    if (!profile) throw new UserError('找不到已保存的 API Key，请重新填写。');
    return { apiKey: store.decryptKey(profile) };
  });

  handle('models:describeManual', async (_event, payload) => {
    const protocol = payload && payload.protocol;
    const role = payload && payload.role === 'prompt' ? 'prompt' : 'image';
    if (!['openai', 'gemini', 'anthropic'].includes(protocol)) throw new UserError('不支持的接口协议。');
    if (role === 'image' && protocol === 'anthropic') {
      throw new UserError('图片模型只支持 OpenAI 兼容或 Gemini 接口。');
    }
    return normalizeModel(protocol, {
      id: payload.id, name: payload.name, source: 'manual', manual: true,
      manualEdit: payload.supportsEdit === true
    }, { role });
  });

  handle('library:pickImage', async () => {
    if (process.env.HUIJING_TEST_PICK_FILE) {
      // Test-only hook for automated UI checks; never set in normal use.
      const asset = store.importUpload(path.resolve(process.env.HUIJING_TEST_PICK_FILE), path.basename(process.env.HUIJING_TEST_PICK_FILE));
      return { canceled: false, asset };
    }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择参考图',
      properties: ['openFile'],
      filters: [{ name: '图片 (PNG / JPG / WebP)', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    });
    if (result.canceled || !result.filePaths.length) return { canceled: true };
    const asset = store.importUpload(result.filePaths[0], path.basename(result.filePaths[0]));
    return { canceled: false, asset };
  });

  handle('library:pickImages', async () => {
    if (process.env.HUIJING_TEST_PICK_FILE) {
      const files = String(process.env.HUIJING_TEST_PICK_FILE).split(path.delimiter).map(item => item.trim()).filter(Boolean);
      const assets = files.map(file => store.importUpload(path.resolve(file), path.basename(file)));
      return { canceled: false, assets };
    }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择参考图（可多选）',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '图片 (PNG / JPG / WebP)', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    });
    if (result.canceled || !result.filePaths.length) return { canceled: true };
    const assets = result.filePaths.map(filePath => store.importUpload(filePath, path.basename(filePath)));
    return { canceled: false, assets };
  });

  handle('library:createGroup', async (_event, payload) => store.createGroup(payload && payload.name));
  handle('library:renameGroup', async (_event, payload) => store.renameGroup(payload && payload.id, payload && payload.name));
  handle('library:moveRecords', async (_event, payload) => store.moveRecords(payload && payload.recordIds, payload && payload.groupId));
  handle('library:deleteRecords', async (_event, payload) => store.deleteRecords(payload && payload.recordIds));
  handle('library:deleteGroup', async (_event, payload) => store.deleteGroup(payload && payload.id, { deleteRecords: !!(payload && payload.deleteRecords) }));

  handle('library:exportImage', async (_event, payload) => {
    const record = store.getRawRecord(payload && payload.recordId);
    if (!record) throw new UserError('找不到要导出的生成记录。');
    if (process.env.HUIJING_TEST_EXPORT_PATH) {
      const destination = path.resolve(process.env.HUIJING_TEST_EXPORT_PATH);
      store.copyRecordTo(record.id, destination);
      return { canceled: false, filePath: destination };
    }
    const ext = record.ext || extOf(record.file) || 'png';
    const defaultName = `Xiaoluhuijing-${padSeq(record.seq)}.${ext}`;
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出图片',
      defaultPath: defaultName,
      filters: [{ name: `${ext.toUpperCase()} 图片`, extensions: [ext] }]
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    store.copyRecordTo(record.id, result.filePath);
    return { canceled: false, filePath: result.filePath };
  });

  handle('library:openDataFolder', async () => {
    const error = await shell.openPath(store.baseDir);
    if (error) throw new UserError('无法打开本地图库文件夹：' + error);
    return true;
  });

  handle('library:generate', async (event, payload) => generateImages(event, payload));

  handle('prompt:refine', async (event, payload) => {
    if (!payload || typeof payload !== 'object') throw new UserError('润色请求不完整。');
    // Only one optimization runs at a time: abort any previous call (for
    // example a mode switch) before starting a new one.
    if (activeRefine) {
      try { activeRefine.controller.abort(); } catch { /* already finished */ }
    }
    const controller = new AbortController();
    const requestId = typeof payload.requestId === 'string' ? payload.requestId.slice(0, 120) : '';
    const sender = event.sender;
    const entry = { controller, requestId, sender };
    activeRefine = entry;
    const onDelta = delta => {
      if (!delta || controller.signal.aborted) return;
      try {
        if (!sender.isDestroyed()) sender.send('prompt:refineDelta', { requestId, delta, kind: 'content' });
      } catch { /* best-effort streaming */ }
    };
    const onReasoning = delta => {
      if (!delta || controller.signal.aborted) return;
      try {
        if (!sender.isDestroyed()) sender.send('prompt:refineDelta', { requestId, delta, kind: 'reasoning' });
      } catch { /* best-effort streaming */ }
    };
    try {
      return await refinePrompt(payload, { signal: controller.signal, onDelta, onReasoning });
    } catch (error) {
      // Cancellation is a normal outcome, not an error dialog.
      if (controller.signal.aborted) return { canceled: true, requestId, mode: payload.mode || 'polish' };
      throw error;
    } finally {
      if (activeRefine === entry) activeRefine = null;
    }
  });

  handle('prompt:cancelRefine', async (_event, payload) => {
    if (activeRefine) {
      const requestId = payload && typeof payload.requestId === 'string' ? payload.requestId : '';
      if (!requestId || !activeRefine.requestId || activeRefine.requestId === requestId) {
        try { activeRefine.controller.abort(); } catch { /* already finished */ }
      }
    }
    return { canceled: true };
  });

  handle('prompt:runAgent', async (event, payload) => {
    if (!payload || typeof payload !== 'object') throw new UserError('润色请求不完整。');
    if (activeAgent) {
      try { activeAgent.controller.abort(); } catch { /* already finished */ }
    }
    const controller = new AbortController();
    const requestId = typeof payload.requestId === 'string' ? payload.requestId.slice(0, 120) : '';
    const sender = event.sender;
    const entry = { controller, requestId, sender };
    activeAgent = entry;
    const onEvent = data => {
      if (controller.signal.aborted) return;
      try {
        if (!sender.isDestroyed()) sender.send('prompt:agentEvent', { ...data, requestId });
      } catch { /* progress is best-effort */ }
    };
    try {
      return await runPromptAgentRequest(payload, { signal: controller.signal, onEvent });
    } catch (error) {
      if (controller.signal.aborted) return { canceled: true, requestId };
      throw error;
    } finally {
      if (activeAgent === entry) activeAgent = null;
    }
  });

  handle('prompt:cancelAgent', async (_event, payload) => {
    if (activeAgent) {
      const requestId = payload && typeof payload.requestId === 'string' ? payload.requestId : '';
      if (!requestId || !activeAgent.requestId || activeAgent.requestId === requestId) {
        try { activeAgent.controller.abort(); } catch { /* already finished */ }
      }
    }
    return { canceled: true };
  });

  handle('prompt:getAgentPrompts', async () => store.getAgentPrompts());
  handle('prompt:saveAgentPrompt', async (_event, payload) => store.saveAgentPrompt(payload && payload.stage, payload && payload.text));
  handle('prompt:resetAgentPrompt', async (_event, payload) => store.resetAgentPrompt(payload && payload.stage));
  handle('prompt:upgradeAgentPrompt', async (_event, payload) => upgradeAgentPromptRequest(payload));

  handle('update:getState', async () => updateController.getState());
  handle('update:check', async () => updateController.checkForUpdates(true));
  handle('update:download', async () => updateController.download());
  handle('update:install', async () => updateController.quitAndInstall());
  handle('settings:setAutoCheck', async (_event, payload) => {
    const enabled = !(payload && payload.enabled === false);
    return { autoCheckUpdates: store.setAutoCheckUpdates(enabled) };
  });
}

function sendProgress(event, progress) {
  try {
    if (!event.sender.isDestroyed()) event.sender.send('generation:progress', progress);
  } catch { /* progress is best-effort */ }
}

async function generateImages(event, payload) {
  if (generationBusy) throw new UserError('正在生成中，请等待当前任务完成。');
  if (!payload || typeof payload !== 'object') throw new UserError('生成请求不完整。');

  const profile = store.getRawProfile(payload.profileId);
  if (!profile) throw new UserError('找不到当前图片模型，请在左上角「模型设置」中重新配置。');
  if (profile.protocol === 'anthropic') {
    throw new UserError('Anthropic Claude 官方接口不能生成图片，请在「模型设置」中为图片模型选择 Gemini 或 OpenAI 兼容接口。');
  }
  const model = profile.models.find(item => item.id === payload.modelId && item.kind === 'image');
  if (!model) throw new UserError('当前图片模型还没有可用的生图模型，请先在「模型设置」中加载并选择模型。');

  const prompt = String(payload.prompt == null ? '' : payload.prompt).trim();
  if (!prompt) throw new UserError('请先写下你想生成的画面。');
  if (prompt.length > 4000) throw new UserError('提示词过长，请控制在 4000 字以内。');

  const apiKey = store.decryptKey(profile);
  const rawSources = Array.isArray(payload.sources) ? payload.sources : (payload.source ? [payload.source] : []);
  let sources = [];
  if (rawSources.length) {
    if (!model.capabilities.supportsEdit) {
      throw new UserError(`当前模型「${model.id}」仅支持文生图，不能使用参考图或继续修改。请清除参考图或换用支持改图的模型。`);
    }
    if (rawSources.length > MAX_SOURCE_IMAGES) {
      throw new UserError(`最多支持 ${MAX_SOURCE_IMAGES} 张参考图。`);
    }
    sources = rawSources.map(item => store.resolveSource(item));
  }
  const sourceInfos = sources.map(item => ({
    kind: item.recordId ? 'record' : 'upload',
    ...(item.recordId ? { recordId: item.recordId } : {}),
    file: item.file,
    ...(item.thumbFile ? { thumbFile: item.thumbFile } : {}),
    name: item.name
  }));

  const params = sanitizeParams(model, payload.params || {});
  const total = params.count;
  const batchId = 'batch-' + crypto.randomUUID();
  let activeGroupId = null;
  for (const source of sources) {
    if (!source.recordId) continue;
    const parentRecord = store.getRawRecord(source.recordId);
    if (parentRecord && parentRecord.groupId) { activeGroupId = parentRecord.groupId; break; }
  }
  const records = [];
  let batchError = null;
  let lastError = null;

  generationBusy = true;
  try {
    sendProgress(event, { done: 0, total, phase: 'start' });
    for (let index = 0; index < total; index++) {
      const started = Date.now();
      try {
        const generated = await providers.generateImage({
          protocol: profile.protocol, profile, apiKey, modelId: model.id, prompt,
          params: { ...params, count: 1 },
          sources: sources.map(item => ({ buffer: item.buffer, mime: item.mime, name: item.name }))
        });
        const asset = store.storeImageBuffer(generated.buffer, 'img');
        const record = store.addRecord({
          prompt, profile, modelId: model.id, params, durationMs: Date.now() - started,
          asset, sourcesInfo: sourceInfos, batchId, groupId: activeGroupId
        });
        if (!activeGroupId) activeGroupId = record.groupId;
        records.push(record);
        sendProgress(event, { done: records.length, total, phase: 'image' });
      } catch (error) {
        lastError = error;
        batchError = error && error.isUserError ? error.message : friendlyError(error, profile.protocol, 'generate', apiKey);
        break;
      }
    }
  } finally {
    generationBusy = false;
  }

  if (!records.length) {
    throw new UserError(batchError || (lastError && lastError.message) || '生成失败，请稍后重试。');
  }
  return {
    records: records.map(record => ({ ...record })),
    warning: batchError ? `已生成 ${records.length} / ${total} 张。后续图片失败：${batchError}` : null,
    state: store.getPublicState()
  };
}

async function refinePrompt(payload, options = {}) {
  if (!payload || typeof payload !== 'object') throw new UserError('润色请求不完整。');
  const profileId = payload.profileId || store.settings.assistantProfileId;
  const profile = profileId ? store.getRawProfile(profileId) : null;
  if (!profile || profile.role !== 'prompt') {
    throw new UserError('请先在「模型设置」中配置提示词模型，再使用润色。');
  }
  const apiKey = store.decryptKey(profile);
  const prompt = String(payload.prompt == null ? '' : payload.prompt).trim();
  if (!prompt) throw new UserError('请先写下画面或修改想法，再使用润色。');
  const modelId = payload.modelId || profile.selectedModel;
  if (!modelId) throw new UserError('请先在「模型设置」中为提示词模型加载并选择模型。');
  if (!(profile.models || []).some(model => model.id === modelId && model.kind === 'text')) {
    throw new UserError('当前提示词模型不可用，请重新打开「模型设置」选择模型。');
  }
  const rawSources = Array.isArray(payload.sources) ? payload.sources : (payload.source ? [payload.source] : []);
  let sources = [];
  if (rawSources.length) sources = rawSources.slice(0, MAX_SOURCE_IMAGES).map(item => store.resolveSource(item));
  try {
    const result = await providers.refinePrompt({
      protocol: profile.protocol, profile, apiKey, modelId, prompt,
      mode: payload.mode, instruction: payload.instruction,
      onDelta: options.onDelta, onReasoning: options.onReasoning, signal: options.signal,
      sources: sources.map(item => ({ buffer: item.buffer, mime: item.mime, name: item.name }))
    });
    return { ...result, profileId: profile.id };
  } catch (error) {
    throw providerFailure(error, profile.protocol, 'refine', apiKey);
  }
}

async function runPromptAgentRequest(payload, options = {}) {
  if (!payload || typeof payload !== 'object') throw new UserError('润色请求不完整。');
  const profileId = payload.profileId || store.settings.assistantProfileId;
  const profile = profileId ? store.getRawProfile(profileId) : null;
  if (!profile || profile.role !== 'prompt') {
    throw new UserError('请先在「模型设置」中配置提示词模型，再使用润色。');
  }
  const apiKey = store.decryptKey(profile);
  const prompt = String(payload.prompt == null ? '' : payload.prompt).trim();
  if (!prompt) throw new UserError('请先写下画面或修改想法，再使用润色。');
  const modelId = payload.modelId || profile.selectedModel;
  if (!modelId) throw new UserError('请先在「模型设置」中为提示词模型加载并选择模型。');
  if (!(profile.models || []).some(model => model.id === modelId && model.kind === 'text')) {
    throw new UserError('当前提示词模型不可用，请重新打开「模型设置」选择模型。');
  }
  const rawSources = Array.isArray(payload.sources) ? payload.sources : [];
  let sources = [];
  if (rawSources.length) sources = rawSources.slice(0, MAX_SOURCE_IMAGES).map(item => store.resolveSource(item));
  const referenceCount = sources.length;
  const thinkingLevel = normalizeThinkingLevel(payload.thinkingLevel);
  const cleanPayload = {
    prompt,
    mode: payload.mode,
    instruction: typeof payload.instruction === 'string' ? payload.instruction : '',
    answers: typeof payload.answers === 'string' ? payload.answers : '',
    skipQuestions: payload.skipQuestions === true,
    followUp: typeof payload.followUp === 'string' ? payload.followUp : '',
    previousResult: typeof payload.previousResult === 'string' ? payload.previousResult : '',
    spec: payload.spec && typeof payload.spec === 'object' ? payload.spec : null,
    referenceCount
  };
  try {
    return await runPromptAgentCore(cleanPayload, {
      signal: options.signal,
      onEvent: options.onEvent,
      runStage: async ({ stage, prompt: stagePrompt, onDelta, onReasoning }) => {
        const result = await providers.refinePrompt({
          protocol: profile.protocol, profile, apiKey, modelId,
          prompt: stagePrompt, mode: stage, instruction: '',
          onDelta, onReasoning, signal: options.signal,
          thinkingLevel, promptOverrides: store.agentPromptOverrides,
          sources: sources.map(item => ({ buffer: item.buffer, mime: item.mime, name: item.name }))
        });
        return result.text;
      }
    });
  } catch (error) {
    if (error && error.isUserError) throw error;
    throw providerFailure(error, profile.protocol, 'refine', apiKey);
  }
}

async function upgradeAgentPromptRequest(payload) {
  if (!payload || typeof payload !== 'object') throw new UserError('升级请求不完整。');
  const stage = String(payload.stage || '');
  if (!AGENT_PROMPT_IDS.includes(stage)) throw new UserError('未知的基准提示词。');
  const currentPrompt = normalizeAgentPromptText(payload.text);
  const profileId = payload.profileId || store.settings.assistantProfileId;
  const profile = profileId ? store.getRawProfile(profileId) : null;
  if (!profile || profile.role !== 'prompt') {
    throw new UserError('请先在「模型设置」中配置提示词模型，再升级基准提示词。');
  }
  const apiKey = store.decryptKey(profile);
  const modelId = payload.modelId || profile.selectedModel;
  if (!modelId) throw new UserError('请先在「模型设置」中为提示词模型加载并选择模型。');
  if (!(profile.models || []).some(model => model.id === modelId && model.kind === 'text')) {
    throw new UserError('当前提示词模型不可用，请重新打开「模型设置」选择模型。');
  }
  const thinkingLevel = normalizeThinkingLevel(payload.thinkingLevel);
  try {
    const result = await providers.refinePrompt({
      protocol: profile.protocol, profile, apiKey, modelId,
      prompt: buildUpgradeInput(stage, currentPrompt),
      mode: 'agent-upgrade', instruction: '',
      thinkingLevel, promptOverrides: store.agentPromptOverrides
    });
    return { stage, ...normalizeUpgradeResult(result.text) };
  } catch (error) {
    if (error && error.isUserError) throw error;
    throw providerFailure(error, profile.protocol, 'refine', apiKey);
  }
}

function setupUpdater() {
  const disabled = process.env.HUIJING_DISABLE_UPDATE === '1' || process.env.HUIJING_DISABLE_UPDATE === 'true';
  updateController = createUpdateController({
    app,
    updater: autoUpdater,
    disabled,
    shouldAutoCheck: () => store.settings.autoCheckUpdates !== false,
    onChange: state => {
      try {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update:status', state);
      } catch { /* the window may be closing */ }
    }
  });
}

function registerMediaProtocol() {
  protocol.handle('hj-media', async request => {
    try {
      const url = new URL(request.url);
      if (url.hostname !== 'asset') return new Response('Not found', { status: 404 });
      const name = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
      if (!safeName(name)) return new Response('Not found', { status: 404 });
      const full = store.assetPath(name);
      if (!fs.existsSync(full)) return new Response('Not found', { status: 404 });
      const data = await fs.promises.readFile(full);
      return new Response(data, {
        status: 200,
        headers: { 'Content-Type': mimeFromName(name), 'Cache-Control': 'no-cache' }
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'renderer', 'assets', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1180,
    minHeight: 700,
    show: false,
    backgroundColor: '#f3f5f9',
    title: '小鹿绘境 — AI 图像工作台 · by @爆小鹿',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
      webSecurity: true
    }
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.once('ready-to-show', () => {
    // Automated UI checks can use a hidden window; normal launches always show it.
    if (!process.env.HUIJING_TEST_HIDDEN) mainWindow.show();
  });
  mainWindow.on('closed', () => { mainWindow = null; });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow.webContents.getURL()) event.preventDefault();
  });
  mainWindow.webContents.session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

function start() {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'hj-media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
  ]);

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    try {
      app.setAppUserModelId('com.baoxiaolu.xiaoluhuijing');
      Menu.setApplicationMenu(null);
      migrateLegacyProfileData();
      store = new Store(app.getPath('userData'));
      store.init();
      setupUpdater();
      registerMediaProtocol();
      registerIpc();
      createWindow();
      const rawDelay = Number(process.env.HUIJING_UPDATE_CHECK_DELAY_MS);
      const delay = Number.isFinite(rawDelay) && rawDelay >= 0 ? rawDelay : 4000;
      updateController.scheduleAutoCheck(delay);
    } catch (error) {
      dialog.showErrorBox('小鹿绘境启动失败', error && error.message ? error.message : String(error));
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && store) createWindow();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

if (!gotLock) {
  app.quit();
} else {
  start();
}
