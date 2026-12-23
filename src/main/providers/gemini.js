'use strict';

const { GoogleGenAI } = require('@google/genai');
const { UserError, REFINE_SYSTEM, cleanRefinedText, toSourceList } = require('./common');
const { normalizeModel, sanitizeParams } = require('../capabilities');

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

/** Prompt refinement with a Gemini text model through generateContent. */
async function refinePrompt({ profile, apiKey, modelId, prompt, source, sources }) {
  if (!prompt || !String(prompt).trim()) throw new UserError('请先写下你想要的画面或修改想法，再使用润色。');
  if (!modelId) throw new UserError('尚未为提示词模型选择模型，请先在「模型设置」中加载并选择模型。');
  const client = makeClient(profile, apiKey, 120000);
  const text = String(prompt).trim();
  const sourceList = toSourceList(source, sources);
  const parts = [];
  for (const item of sourceList) {
    parts.push({ inlineData: { mimeType: item.mime || 'image/png', data: item.buffer.toString('base64') } });
  }
  parts.push({ text });
  const call = contentParts => client.models.generateContent({
    model: modelId,
    contents: [{ role: 'user', parts: contentParts }],
    config: { systemInstruction: REFINE_SYSTEM, temperature: 0.4, maxOutputTokens: 1200 }
  });
  let response;
  try {
    response = await call(parts);
  } catch (error) {
    const status = Number(error && (error.status ?? error.statusCode ?? error.code));
    if (!sourceList.length || (status !== 400 && status !== 422)) throw error;
    response = await call([{ text }]);
  }
  const candidates = response && Array.isArray(response.candidates) ? response.candidates : [];
  const candidate = candidates[0];
  const responseParts = candidate && candidate.content && Array.isArray(candidate.content.parts) ? candidate.content.parts : [];
  const cleaned = cleanRefinedText(responseParts.filter(part => part && part.text && !part.thought).map(part => part.text).join('\n'));
  if (!cleaned) {
    const blockReason = response && response.promptFeedback && response.promptFeedback.blockReason;
    if (blockReason) throw new UserError(`请求被模型的安全策略拦截（${blockReason}），请调整提示词或参考图后重试。`);
    throw new UserError('提示词模型没有返回可用的提示词，请重试。');
  }
  return { text: cleaned.slice(0, 4000), model: modelId };
}

module.exports = { normalizeGeminiEndpoint, listModels, generateImage, refinePrompt };
