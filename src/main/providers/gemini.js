'use strict';

const { GoogleGenAI } = require('@google/genai');
const { UserError, cleanRefinedText, toSourceList } = require('./common');
const { resolveRefineMode } = require('../prompt-modes');
const { normalizeModel, sanitizeParams } = require('../capabilities');
const { geminiThinkingConfig } = require('../thinking');

/** The official Gemini endpoint defaults to v1beta; accept a base URL that already includes a version. */
function normalizeGeminiEndpoint(raw) {
  const url = new URL(String(raw || '').trim());
  let path = url.pathname.replace(/\/+$/, '');
  let apiVersion = 'v1beta';
  if (/\/v1beta$/.test(path)) {
    apiVersion = 'v1beta';
    path = path.replace(/\/v1beta$/, '');
  } else if (/\/v1$/.test(path)) {
    apiVersion = 'v1';
    path = path.replace(/\/v1$/, '');
  }
  url.pathname = path || '/';
  url.search = '';
  url.hash = '';
  return { baseUrl: url.toString().replace(/\/+$/, ''), apiVersion };
}

function makeClient(profile, apiKey, timeout) {
  const endpoint = normalizeGeminiEndpoint(profile.baseUrl);
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      baseUrl: endpoint.baseUrl,
      apiVersion: endpoint.apiVersion,
      timeout
    }
  });
}

async function listModels(profile, apiKey) {
  const client = makeClient(profile, apiKey, 60000);
  const pager = await client.models.list();
  const items = [];
  const seen = new Set();
  async function consume(model) {
    const id = String(model && (model.name || model.id) || '').trim().replace(/^models\//, '');
    if (!id || seen.has(id)) return;
    seen.add(id);
    items.push({ id, displayName: model.displayName || undefined });
  }
  if (pager && typeof pager[Symbol.asyncIterator] === 'function') {
    for await (const model of pager) await consume(model);
  } else if (pager && Array.isArray(pager.models)) {
    for (const model of pager.models) await consume(model);
  }
  return items;
}

function pushConfig(config, p) {
  if (p.seed != null) config.seed = p.seed;
  return config;
}

async function generateImage({ profile, apiKey, modelId, prompt, params, source, sources }) {
  const model = normalizeModel('gemini', { id: modelId });
  if (model.kind !== 'image') throw new UserError('所选模型不是图像模型，请换用生图模型。');
  const caps = model.capabilities;
  const sourceList = toSourceList(source, sources);
  if (sourceList.length && !caps.supportsEdit) throw new UserError('当前模型仅支持文生图，不能使用参考图或继续修改。');
  const p = sanitizeParams(model, params);
  const client = makeClient(profile, apiKey, 300000);

  const parts = [];
  for (const item of sourceList) {
    parts.push({ inlineData: { mimeType: item.mime || 'image/png', data: item.buffer.toString('base64') } });
  }
  const promptText = sourceList.length > 1
    ? `参考图共 ${sourceList.length} 张，按提供顺序编号为：参考图一、参考图二…；请按提示词中的编号理解。\n\n${prompt}`
    : prompt;
  parts.push({ text: promptText });

  const config = pushConfig({
    responseModalities: ['TEXT', 'IMAGE'],
    imageConfig: {
      aspectRatio: p.ratio,
      ...(p.resolution ? { imageSize: p.resolution } : {})
    }
  }, p);

  const response = await client.models.generateContent({
    model: modelId,
    contents: [{ role: 'user', parts }],
    config
  });

  const candidates = response && Array.isArray(response.candidates) ? response.candidates : [];
  const candidate = candidates[0];
  const responseParts = candidate && candidate.content && Array.isArray(candidate.content.parts) ? candidate.content.parts : [];
  const imagePart = responseParts.find(part => part && part.inlineData && part.inlineData.data && /^image\//i.test(String(part.inlineData.mimeType || 'image/png')));

  if (!imagePart) {
    const blockReason = response && response.promptFeedback && response.promptFeedback.blockReason;
    if (blockReason) throw new UserError(`请求被模型的安全策略拦截（${blockReason}），请调整提示词或参考图后重试。`);
    const text = responseParts.filter(part => part && part.text && !part.thought).map(part => part.text).join(' ').trim();
    const finishReason = candidate && candidate.finishReason;
    const extra = text ? `：${text.slice(0, 240)}` : finishReason ? `（finishReason: ${finishReason}）` : '';
    throw new UserError(`模型没有返回图片${extra}。可以尝试调整提示词或更换支持生图的模型。`);
  }

  return {
    buffer: Buffer.from(String(imagePart.inlineData.data), 'base64'),
    mimeHint: imagePart.inlineData.mimeType || 'image/png'
  };
}

/** Visible (non-thought) text from a Gemini response or stream chunk. */
function geminiResponseText(response) {
  const candidates = response && Array.isArray(response.candidates) ? response.candidates : [];
  const candidate = candidates[0];
  const parts = candidate && candidate.content && Array.isArray(candidate.content.parts) ? candidate.content.parts : [];
  return parts.filter(part => part && part.text && !part.thought).map(part => part.text).join('');
}

/** Thinking tokens (Gemini thinking models mark them with `thought: true`). */
function geminiThoughtText(response) {
  const candidates = response && Array.isArray(response.candidates) ? response.candidates : [];
  const candidate = candidates[0];
  const parts = candidate && candidate.content && Array.isArray(candidate.content.parts) ? candidate.content.parts : [];
  return parts.filter(part => part && part.thought && typeof part.text === 'string' && part.text).map(part => part.text).join('');
}

/**
 * Prompt optimization with a Gemini text model. Streams token by token when
 * `onDelta` is supplied; accepts an AbortSignal for cancellation otherwise.
 */
async function refinePrompt({ profile, apiKey, modelId, prompt, source, sources, mode, instruction, onDelta, onReasoning, signal, thinkingLevel, promptOverrides }) {
  if (!prompt || !String(prompt).trim()) throw new UserError('请先写下你想要的画面或修改想法，再使用润色。');
  if (!modelId) throw new UserError('尚未为提示词模型选择模型，请先在「模型设置」中加载并选择模型。');
  const refineMode = resolveRefineMode(mode, instruction, promptOverrides);
  const thinkingConfig = geminiThinkingConfig(modelId, thinkingLevel);
  const streaming = typeof onDelta === 'function';
  const client = makeClient(profile, apiKey, 120000);
  const text = String(prompt).trim();
  const sourceList = toSourceList(source, sources);
  const buildParts = withImages => {
    const parts = [];
    if (withImages) {
      for (const item of sourceList) {
        parts.push({ inlineData: { mimeType: item.mime || 'image/png', data: item.buffer.toString('base64') } });
      }
    }
    parts.push({ text });
    return parts;
  };
  const config = {
    systemInstruction: refineMode.systemPrompt,
    temperature: refineMode.temperature,
    maxOutputTokens: refineMode.maxTokens,
    ...(thinkingConfig ? { thinkingConfig } : {}),
    ...(signal ? { abortSignal: signal } : {})
  };
  const request = (parts, stream) => {
    const body = { model: modelId, contents: [{ role: 'user', parts }], config };
    return stream ? client.models.generateContentStream(body) : client.models.generateContent(body);
  };

  let emitted = false;
  let reasoningEmitted = false;
  let lastResponse = null;
  const attempt = async withImages => {
    const response = await request(buildParts(withImages), streaming);
    if (!streaming) {
      lastResponse = response;
      return cleanRefinedText(geminiResponseText(response));
    }
    let accumulated = '';
    for await (const chunk of response) {
      lastResponse = chunk;
      const thought = geminiThoughtText(chunk);
      if (thought) {
        reasoningEmitted = true;
        try { if (typeof onReasoning === 'function') onReasoning(thought); } catch { /* progress is best-effort */ }
      }
      const delta = geminiResponseText(chunk);
      if (!delta) continue;
      emitted = true;
      accumulated += delta;
      try { onDelta(delta); } catch { /* a listener error must not break the stream */ }
    }
    return cleanRefinedText(accumulated);
  };

  let cleaned;
  try {
    cleaned = await attempt(sourceList.length > 0);
  } catch (error) {
    const status = Number(error && (error.status ?? error.statusCode ?? error.code));
    if (!sourceList.length || emitted || reasoningEmitted || (status !== 400 && status !== 422)) throw error;
    cleaned = await attempt(false);
  }
  if (!cleaned) {
    const blockReason = lastResponse && lastResponse.promptFeedback && lastResponse.promptFeedback.blockReason;
    if (blockReason) throw new UserError(`请求被模型的安全策略拦截（${blockReason}），请调整提示词或参考图后重试。`);
    throw new UserError('提示词模型没有返回可用的提示词，请重试。');
  }
  return { text: cleaned.slice(0, 4000), model: modelId, mode: refineMode.id };
}

module.exports = { normalizeGeminiEndpoint, listModels, generateImage, refinePrompt };
