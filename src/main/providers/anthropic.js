'use strict';

const Anthropic = require('@anthropic-ai/sdk').default || require('@anthropic-ai/sdk').Anthropic;
const { UserError, cleanRefinedText, toSourceList } = require('./common');
const { resolveRefineMode } = require('../prompt-modes');
const { anthropicOutputConfig } = require('../thinking');

function normalizeAnthropicBaseUrl(raw) {
  const url = new URL(String(raw || '').trim());
  let path = url.pathname.replace(/\/+$/, '');
  if (/\/v1$/.test(path)) path = path.replace(/\/v1$/, '');
  url.pathname = path || '/';
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/+$/, '');
}

function makeClient(profile, apiKey, timeout = 60000) {
  return new Anthropic({
    apiKey,
    baseURL: normalizeAnthropicBaseUrl(profile.baseUrl),
    timeout,
    maxRetries: 1,
    // The current SDK sends `Authorization: Bearer <key>`. Older
    // Anthropic-compatible relays expect the traditional `x-api-key`; sending
    // the same key in both headers keeps official access and relays working.
    defaultHeaders: { 'x-api-key': apiKey }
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
    items.push({ id, displayName: model.display_name || model.displayName || undefined });
  }
  if (page && typeof page[Symbol.asyncIterator] === 'function') {
    for await (const model of page) await consume(model);
  } else if (page && Array.isArray(page.data)) {
    for (const model of page.data) await consume(model);
  }
  return items;
}

async function refinePrompt({ profile, apiKey, modelId, prompt, source, sources, mode, instruction, onDelta, onReasoning, signal, thinkingLevel, promptOverrides }) {
  if (!prompt || !String(prompt).trim()) throw new UserError('请先写下你想要的画面或修改想法，再使用润色。');
  if (!modelId) throw new UserError('尚未为提示词模型选择模型，请先在「模型设置」中加载并选择模型。');
  const refineMode = resolveRefineMode(mode, instruction, promptOverrides);
  const outputConfig = anthropicOutputConfig(thinkingLevel);
  const streaming = typeof onDelta === 'function';
  const client = makeClient(profile, apiKey, 120000);
  const sourceList = toSourceList(source, sources);
  const content = [];
  for (const item of sourceList) {
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: item.mime || 'image/png', data: item.buffer.toString('base64') }
    });
  }
  content.push({ type: 'text', text: String(prompt).trim() });
  const message = await client.messages.create({
    model: modelId,
    max_tokens: refineMode.maxTokens,
    temperature: refineMode.temperature,
    system: refineMode.systemPrompt,
    messages: [{ role: 'user', content }],
    ...(outputConfig ? { output_config: outputConfig } : {}),
    ...(streaming ? { stream: true } : {})
  }, signal ? { signal } : undefined);
  if (streaming) {
    let accumulated = '';
    for await (const event of message) {
      if (!event || event.type !== 'content_block_delta') continue;
      const delta = event.delta;
      if (delta && delta.type === 'thinking_delta' && typeof delta.thinking === 'string' && delta.thinking) {
        try { if (typeof onReasoning === 'function') onReasoning(delta.thinking); } catch { /* progress is best-effort */ }
        continue;
      }
      if (!delta || delta.type !== 'text_delta' || typeof delta.text !== 'string' || !delta.text) continue;
      accumulated += delta.text;
      try { onDelta(delta.text); } catch { /* a listener error must not break the stream */ }
    }
    const streamed = cleanRefinedText(accumulated);
    if (!streamed) throw new UserError('提示词模型没有返回可用的提示词，请重试。');
    return { text: streamed.slice(0, 4000), model: modelId, mode: refineMode.id };
  }
  const blocks = message && Array.isArray(message.content) ? message.content : [];
  const text = cleanRefinedText(blocks.filter(block => block && block.type === 'text').map(block => block.text || '').join('\n'));
  if (!text) throw new UserError('提示词模型没有返回可用的提示词，请重试。');
  return { text: text.slice(0, 4000), model: modelId, mode: refineMode.id };
}

module.exports = { normalizeAnthropicBaseUrl, listModels, refinePrompt };
