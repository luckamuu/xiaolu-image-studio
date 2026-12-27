'use strict';

const OpenAI = require('openai').default;
const { toFile } = require('openai');
const { UserError, cleanRefinedText, toSourceList } = require('./common');
const { resolveRefineMode } = require('../prompt-modes');
const { normalizeModel, sanitizeParams } = require('../capabilities');
const { openAIReasoningEffort } = require('../thinking');

// GPT Image 2 family accepts flexible WIDTHxHEIGHT sizes (multiples of 16,
// edge <= 3840, long/short <= 3:1, 655,360..8,294,400 pixels). These are the
// official GPT Image 2.5/2.6 ratio -> resolution mappings.
const GPT_FLEX_SIZES = {
  '1K': {
    '1:1': '1024x1024', '3:2': '1536x1024', '2:3': '1024x1536', '4:3': '1024x768', '3:4': '768x1024',
    '5:4': '1280x1024', '4:5': '1024x1280', '16:9': '1536x864', '9:16': '864x1536',
    '2:1': '2048x1024', '1:2': '1024x2048', '21:9': '2016x864', '9:21': '864x2016',
    '3:1': '1536x512', '1:3': '512x1536'
  },
  '2K': {
    '1:1': '2048x2048', '3:2': '2048x1360', '2:3': '1360x2048', '4:3': '2048x1536', '3:4': '1536x2048',
    '5:4': '2560x2048', '4:5': '2048x2560', '16:9': '2048x1152', '9:16': '1152x2048',
    '2:1': '2688x1344', '1:2': '1344x2688', '21:9': '2688x1152', '9:21': '1152x2688',
    '3:1': '3072x1024', '1:3': '1024x3072'
  },
  '4K': {
    '1:1': '2880x2880', '3:2': '3520x2336', '2:3': '2336x3520', '4:3': '3312x2480', '3:4': '2480x3312',
    '5:4': '3216x2576', '4:5': '2576x3216', '16:9': '3840x2160', '9:16': '2160x3840',
    '2:1': '3840x1920', '1:2': '1920x3840', '21:9': '3840x1648', '9:21': '1648x3840',
    '3:1': '3840x1280', '1:3': '1280x3840'
  }
};
const GPT_FLEX_AREA = { '1K': 1572864, '2K': 4194304, '4K': 8294400 };

function supportsFlexibleGptSizes(modelId) {
  return /(^|\/)gpt-image-(?:2(?:\.[0-9]+)?|3)(?:-|$)/.test(String(modelId || '').toLowerCase());
}

function flexibleGptSizeFor(ratio, resolution) {
  const tier = GPT_FLEX_SIZES[resolution] || GPT_FLEX_SIZES['1K'];
  if (tier[ratio]) return tier[ratio];
  const match = /^([1-9]\d{0,2}):([1-9]\d{0,2})$/.exec(String(ratio || ''));
  if (!match) return null;
  const rw = Number(match[1]);
  const rh = Number(match[2]);
  // A custom ratio outside the official 15-ratio table: build a valid size near the tier's pixel budget.
  const target = GPT_FLEX_AREA[resolution] || GPT_FLEX_AREA['1K'];
  let w = Math.floor(Math.sqrt(target * rw / rh) / 16) * 16;
  let h = Math.floor(Math.sqrt(target * rh / rw) / 16) * 16;
  if (w > 3840) { w = 3840; h = Math.floor((w * rh / rw) / 16) * 16; }
  if (h > 3840) { h = 3840; w = Math.floor((h * rw / rh) / 16) * 16; }
  if (w < 16 || h < 16) return null;
  return `${w}x${h}`;
}

function normalizeOpenAIBaseUrl(raw) {
  const url = new URL(String(raw || '').trim());
  let path = url.pathname.replace(/\/+$/, '');
  if (!path) path = '/v1';
  url.pathname = path;
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/+$/, '');
}

function makeClient(profile, apiKey, timeout) {
  return new OpenAI({
    apiKey,
    baseURL: normalizeOpenAIBaseUrl(profile.baseUrl),
    timeout,
    maxRetries: 1
  });
}

async function listModels(profile, apiKey) {
  const client = makeClient(profile, apiKey, 60000);
  const page = await client.models.list();
  const items = [];
  const seen = new Set();
  async function consume(model) {
    const id = String(model && model.id || '').trim();
    if (!id || seen.has(id)) return;
    seen.add(id);
    items.push({ id, name: id });
  }
  if (page && typeof page[Symbol.asyncIterator] === 'function') {
    for await (const model of page) await consume(model);
  } else if (page && Array.isArray(page.data)) {
    for (const model of page.data) await consume(model);
  }
  return items;
}

function sizeFor(model, ratio, resolution = '1K') {
  const family = model.capabilities.family;
  if (family === 'dall-e-3' || family === 'dalle3') {
    return { '1:1': '1024x1024', '16:9': '1792x1024', '9:16': '1024x1792' }[ratio] || null;
  }
  if (family === 'dalle2') return ratio === '1:1' ? '1024x1024' : null;
  if (family === 'gpt-image') {
    if (supportsFlexibleGptSizes(model.id)) return flexibleGptSizeFor(ratio, resolution);
    return { '1:1': '1024x1024', '3:2': '1536x1024', '2:3': '1024x1536' }[ratio] || customSizeFor(ratio);
  }
  // Conservative defaults for a manually added OpenAI-compatible image model.
  return { '1:1': '1024x1024', '3:2': '1536x1024', '2:3': '1024x1536' }[ratio] || customSizeFor(ratio);
}

/** Build a 16px-aligned size for a custom width:height ratio (relay / compatible models). */
function customSizeFor(ratio) {
  const match = /^([1-9]\d{0,2}):([1-9]\d{0,2})$/.exec(String(ratio || ''));
  if (!match) return null;
  const rw = Number(match[1]);
  const rh = Number(match[2]);
  const longEdge = 1536;
  const step = 16;
  let w, h;
  if (rw >= rh) {
    w = longEdge;
    h = Math.max(step, Math.round((longEdge * rh / rw) / step) * step);
  } else {
    h = longEdge;
    w = Math.max(step, Math.round((longEdge * rw / rh) / step) * step);
  }
  if (w < 256 || h < 256) return null;
  return `${w}x${h}`;
}

async function readImageResult(response) {
  const data = response && Array.isArray(response.data) ? response.data : [];
  if (!data.length) throw new UserError('接口调用成功，但没有返回图片数据。');
  const first = data[0];
  let buffer;
  if (first && first.b64_json) {
    buffer = Buffer.from(String(first.b64_json), 'base64');
  } else if (first && first.url) {
    let download;
    try {
      download = await fetch(first.url, { signal: AbortSignal.timeout(120000) });
    } catch (error) {
      throw new UserError('图片已经生成，但下载结果链接失败，请重试。');
    }
    if (!download.ok) throw new UserError(`图片已经生成，但下载结果链接失败（HTTP ${download.status}）。`);
    buffer = Buffer.from(await download.arrayBuffer());
  }
  if (!buffer || !buffer.length) throw new UserError('接口返回的图片数据为空。');
  return { buffer, mimeHint: first.mime_type || null };
}

async function generateImage({ profile, apiKey, modelId, prompt, params, source, sources }) {
  const model = normalizeModel('openai', { id: modelId });
  if (model.kind !== 'image') throw new UserError('所选模型不是图像模型，请换用生图模型。');
  const caps = model.capabilities;
  const sourceList = toSourceList(source, sources);
  if (sourceList.length && !caps.supportsEdit) throw new UserError('当前模型仅支持文生图，不能使用参考图或继续修改。');
  const p = sanitizeParams(model, params);
  const client = makeClient(profile, apiKey, 300000);

  const body = {
    model: modelId,
    prompt,
    n: 1
  };
  const size = sizeFor(model, p.ratio, p.resolution);
  if (size) body.size = size;
  if (p.quality) body.quality = p.quality;

  const family = caps.family;
  if (family === 'gpt-image') {
    if (p.format) body.output_format = p.format;
  } else if (family === 'dall-e-3' || family === 'dalle3' || family === 'dalle2') {
    body.response_format = 'b64_json';
  }
  // Manually added relay models get only the minimal official Images fields
  // (model, prompt, n, size) to avoid sending unsupported quality/format flags.

  let response;
  if (sourceList.length) {
    const files = await Promise.all(sourceList.map((item, index) =>
      toFile(item.buffer, item.name || `reference-${index + 1}.png`, { type: item.mime || 'image/png' })
    ));
    const editPrompt = sourceList.length > 1
      ? `参考图共 ${sourceList.length} 张，按提供顺序编号为：参考图一、参考图二…；请按提示词中的编号理解。\n\n${prompt}`
      : prompt;
    response = await client.images.edit({ ...body, prompt: editPrompt, image: files.length === 1 ? files[0] : files });
  } else {
    response = await client.images.generate(body);
  }
  return readImageResult(response);
}

function messageText(response) {
  const choice = response && Array.isArray(response.choices) ? response.choices[0] : null;
  const content = choice && choice.message ? choice.message.content : '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map(part => {
      if (typeof part === 'string') return part;
      if (part && typeof part.text === 'string') return part.text;
      if (part && typeof part.content === 'string') return part.content;
      return '';
    }).join('\n');
  }
  return '';
}

/** Normalise a Chat Completions delta field: a string or an array of text parts. */
function deltaValueText(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value.map(part => {
      if (typeof part === 'string') return part;
      if (part && typeof part.text === 'string') return part.text;
      if (part && typeof part.content === 'string') return part.content;
      return '';
    }).join('');
  }
  return '';
}

/**
 * Reasoning models (DeepSeek-V4.1-Flash and other OpenAI-compatible thinking
 * models) stream their chain of thought in `reasoning_content` (some relays
 * use `reasoning`) before they send the actual `content`. Both are returned
 * so the UI can show that the model is thinking instead of looking frozen.
 */
function streamDeltaParts(chunk) {
  const choice = chunk && Array.isArray(chunk.choices) ? chunk.choices[0] : null;
  const delta = choice && choice.delta ? choice.delta : {};
  return {
    content: deltaValueText(delta.content),
    reasoning: deltaValueText(delta.reasoning_content) || deltaValueText(delta.reasoning)
  };
}

/**
 * Prompt optimization through the OpenAI-compatible Chat Completions API.
 * This covers OpenAI, DeepSeek and the many OpenAI-compatible relays.
 *
 * When `onDelta` is supplied the request streams token by token; otherwise it
 * uses the original non-streaming call. `signal` aborts either form.
 */
async function refinePrompt({ profile, apiKey, modelId, prompt, source, sources, mode, instruction, onDelta, onReasoning, signal, thinkingLevel, promptOverrides }) {
  if (!prompt || !String(prompt).trim()) throw new UserError('请先写下你想要的画面或修改想法，再使用润色。');
  if (!modelId) throw new UserError('尚未为提示词模型选择模型，请先在「模型设置」中加载并选择模型。');
  const refineMode = resolveRefineMode(mode, instruction, promptOverrides);
  const reasoningEffort = openAIReasoningEffort(thinkingLevel);
  const streaming = typeof onDelta === 'function';
  const client = makeClient(profile, apiKey, 120000);
  const text = String(prompt).trim();
  const sourceList = toSourceList(source, sources);
  const userContent = withImage => {
    if (!withImage || !sourceList.length) return text;
    const images = sourceList.map(item => ({
      type: 'image_url', image_url: { url: `data:${item.mime || 'image/png'};base64,${item.buffer.toString('base64')}` }
    }));
    if (sourceList.length === 1) return [{ type: 'text', text }, images[0]];
    return [
      ...images,
      { type: 'text', text: `参考图共 ${sourceList.length} 张，按提供顺序编号为：参考图一、参考图二…；请保留提示词中的这些指代。\n\n${text}` }
    ];
  };
  const request = withImage => client.chat.completions.create({
    model: modelId,
    messages: [
      { role: 'system', content: refineMode.systemPrompt },
      { role: 'user', content: userContent(withImage) }
    ],
    temperature: refineMode.temperature,
    max_tokens: refineMode.maxTokens,
    ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
    ...(streaming ? { stream: true } : {})
  }, signal ? { signal } : undefined);

  let emitted = false;
  let reasoningEmitted = false;
  const attempt = async withImage => {
    const response = await request(withImage);
    if (!streaming) return cleanRefinedText(messageText(response));
    let accumulated = '';
    for await (const chunk of response) {
      const { content: delta, reasoning } = streamDeltaParts(chunk);
      if (reasoning) {
        reasoningEmitted = true;
        try { if (typeof onReasoning === 'function') onReasoning(reasoning); } catch { /* progress is best-effort */ }
      }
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
    // Some text-only models (for example DeepSeek's chat models) reject image
    // parts. Fall back to a text-only refinement instead of failing outright —
    // but never replay a request that already streamed partial output.
    const status = Number(error && (error.status ?? error.statusCode ?? error.code));
    if (!sourceList.length || emitted || reasoningEmitted || (status !== 400 && status !== 422)) throw error;
    cleaned = await attempt(false);
  }
  if (!cleaned) throw new UserError('提示词模型没有返回可用的提示词，请重试。');
  return { text: cleaned.slice(0, 4000), model: modelId, mode: refineMode.id };
}

module.exports = { normalizeOpenAIBaseUrl, listModels, generateImage, refinePrompt, readImageResult };
