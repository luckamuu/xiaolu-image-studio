import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const caps = require('../src/main/capabilities.js');
const openai = require('../src/main/providers/openai.js');
const gemini = require('../src/main/providers/gemini.js');
const anthropic = require('../src/main/providers/anthropic.js');
const { friendlyError } = require('../src/main/providers/common.js');
const { resolveRefineMode, normalizePromptMode, normalizeInstruction, PROMPT_MODE_IDS } = require('../src/main/prompt-modes.js');
const thinking = require('../src/main/thinking.js');

// A valid 1×1 transparent PNG, enough for SDK and response checks.
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const PNG_BUFFER = Buffer.from(PNG_B64, 'base64');

const requests = [];
const server = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const url = new URL(req.url, 'http://127.0.0.1');
  requests.push({ method: req.method, path: url.pathname, headers: req.headers, body });
  const send = (status, payload) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  };
  const p = url.pathname;

  if (p === '/v1/models' && req.method === 'GET') {
    if (req.headers['x-api-key']) {
      return send(200, { data: [
        { id: 'claude-sonnet-latest', type: 'model', display_name: 'Claude Sonnet', created_at: '2026-01-01T00:00:00Z' },
        { id: 'claude-haiku-latest', type: 'model', display_name: 'Claude Haiku', created_at: '2026-01-01T00:00:00Z' }
      ], has_more: false, first_id: 'claude-sonnet-latest', last_id: 'claude-haiku-latest' });
    }
    if (req.headers.authorization !== 'Bearer test-openai-key') return send(401, { error: { message: 'Incorrect API key provided', type: 'invalid_request_error' } });
    return send(200, { object: 'list', data: [
      { id: 'gpt-image-1.5', object: 'model', created: 1, owned_by: 'test' },
      { id: 'dall-e-3', object: 'model', created: 1, owned_by: 'test' },
      { id: 'gpt-4o-mini', object: 'model', created: 1, owned_by: 'test' },
      { id: 'deepseek-chat', object: 'model', created: 1, owned_by: 'test' }
    ] });
  }
  if (p === '/v1/chat/completions' && req.method === 'POST') {
    if (req.headers.authorization !== 'Bearer test-openai-key') return send(401, { error: { message: 'Incorrect API key provided' } });
    const chat = JSON.parse(body.toString('utf8'));
    const messages = Array.isArray(chat.messages) ? chat.messages : [];
    const hasImage = messages.some(message => Array.isArray(message.content) && message.content.some(part => part.type === 'image_url'));
    if (hasImage) return send(400, { error: { message: 'image_url is not supported by this model' } });
    if (chat.stream === true) {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      const frames = [
        { choices: [{ index: 0, delta: { role: 'assistant', reasoning_content: '先理解画面，' }, finish_reason: null }] },
        { choices: [{ index: 0, delta: { content: '雨夜灯塔，' }, finish_reason: null }] },
        { choices: [{ index: 0, delta: { content: '电影感构图。' }, finish_reason: null }] },
        { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }
      ];
      for (const frame of frames) {
        res.write('data: ' + JSON.stringify({ id: 'chatcmpl_test', object: 'chat.completion.chunk', created: 1, model: chat.model, ...frame }) + '\n\n');
      }
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }
    return send(200, {
      id: 'chatcmpl_test', object: 'chat.completion', created: 1, model: chat.model,
      choices: [{ index: 0, message: { role: 'assistant', content: '优化后的提示词：雨夜灯塔，电影感构图。' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 12, total_tokens: 22 }
    });
  }
  if (p === '/v1/images/generations' && req.method === 'POST') {
    if (req.headers.authorization !== 'Bearer test-openai-key') return send(401, { error: { message: 'Incorrect API key provided' } });
    return send(200, { created: 1, data: [{ b64_json: PNG_B64 }] });
  }
  if (p === '/v1/images/edits' && req.method === 'POST') {
    if (req.headers.authorization !== 'Bearer test-openai-key') return send(401, { error: { message: 'Incorrect API key provided' } });
    return send(200, { created: 1, data: [{ b64_json: PNG_B64 }] });
  }
  if (p === '/v1beta/models' && req.method === 'GET') {
    return send(200, { models: [
      { name: 'models/gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', supportedActions: ['generateContent'] },
      { name: 'models/gemini-2.5-flash-image', displayName: 'Gemini 2.5 Flash Image', supportedActions: ['generateContent'] },
      { name: 'models/gemini-3-pro-image', displayName: 'Gemini 3 Pro Image', supportedActions: ['generateContent'] },
      { name: 'models/imagen-4.0-generate-001', displayName: 'Imagen 4', supportedActions: ['predict'] }
    ] });
  }
  if (p.endsWith(':generateContent') && req.method === 'POST') {
    const payload = JSON.parse(body.toString('utf8'));
    if (JSON.stringify(payload.contents || []).includes('画一个雨夜灯塔') && !JSON.stringify(payload.contents || []).includes('inlineData')) {
      return send(200, { candidates: [{ content: { role: 'model', parts: [
        { text: '优化后的提示词：雨夜灯塔，电影感构图。' }
      ] }, finishReason: 'STOP' }] });
    }
    return send(200, { candidates: [{ content: { role: 'model', parts: [
      { text: 'done' },
      { inlineData: { mimeType: 'image/png', data: PNG_B64 } }
    ] }, finishReason: 'STOP' }] });
  }
  if (p.endsWith(':streamGenerateContent') && req.method === 'POST') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write('data: ' + JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: '先想构图。', thought: true }, { text: '雨夜灯塔，' }] }, index: 0 }] }) + '\n\n');
    res.write('data: ' + JSON.stringify({
      candidates: [{ content: { role: 'model', parts: [{ text: '电影感构图。' }] }, finishReason: 'STOP', index: 0 }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 12, totalTokenCount: 22 }
    }) + '\n\n');
    res.end();
    return;
  }
  if (p.endsWith(':predict') && req.method === 'POST') {
    return send(200, { predictions: [{ bytesBase64Encoded: PNG_B64, mimeType: 'image/png' }] });
  }
  if (p === '/v1/messages' && req.method === 'POST') {
    if (req.headers['x-api-key'] !== 'test-ant-key' && req.headers.authorization !== 'Bearer test-ant-key') return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
    const messageBody = JSON.parse(body.toString('utf8'));
    if (messageBody.stream === true) {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      const event = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
      event('message_start', { type: 'message_start', message: { id: 'msg_test', type: 'message', role: 'assistant', model: messageBody.model || 'claude-sonnet-latest', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0 } } });
      event('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
      event('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: '先想构图。' } });
      event('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '雨夜灯塔，' } });
      event('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '电影感构图。' } });
      event('content_block_stop', { type: 'content_block_stop', index: 0 });
      event('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 12 } });
      event('message_stop', { type: 'message_stop' });
      res.end();
      return;
    }
    return send(200, { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-sonnet-latest', content: [{ type: 'text', text: '优化后的提示词：雨夜灯塔，电影感构图。' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 12 } });
  }
  return send(404, { error: { message: 'not found: ' + p } });
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;
test.after(() => new Promise(resolve => server.close(resolve)));

test('capabilities: infers image families and sensible parameter surfaces', () => {
  const gpt = caps.normalizeModel('openai', { id: 'gpt-image-1.5' });
  assert.equal(gpt.kind, 'image'); assert.equal(gpt.recommended, true);
  assert.equal(gpt.capabilities.supportsEdit, true);
  assert.deepEqual(gpt.capabilities.ratios, ['1:1', '3:2', '2:3']);
  assert.deepEqual(gpt.capabilities.formats.map(f => f.value), ['png', 'jpeg', 'webp']);
  assert.ok(gpt.capabilities.qualities.some(q => q.value === 'high'));

  const gpt26 = caps.normalizeModel('openai', { id: 'gpt-image-2.6-sunburst' });
  assert.deepEqual(gpt26.capabilities.resolutions, ['1K', '2K', '4K']);
  assert.ok(gpt26.capabilities.qualities.some(q => q.value === 'max'));
  assert.deepEqual(gpt26.capabilities.ratios, ['1:1', '3:2', '2:3', '4:3', '16:9', '9:16']);

  const dalle = caps.normalizeModel('openai', { id: 'dall-e-3' });
  assert.equal(dalle.capabilities.supportsEdit, false);
  assert.deepEqual(dalle.capabilities.ratios, ['1:1', '16:9', '9:16']);

  const gem = caps.normalizeModel('gemini', { id: 'gemini-3-pro-image' });
  assert.equal(gem.capabilities.supportsEdit, true);
  assert.deepEqual(gem.capabilities.resolutions, ['1K', '2K', '4K']);
  assert.equal(gem.capabilities.seed, true);

  const claude = caps.normalizeModel('anthropic', { id: 'claude-sonnet-latest' });
  assert.equal(claude.kind, 'text'); assert.equal(claude.capabilities.supportsEdit, false);
  assert.ok(claude.caps.includes('优化提示词'));
});

test('capabilities: manual relay models respect the 支持改图 override', () => {
  const yes = caps.normalizeModel('openai', { id: 'my-flux-kontext', source: 'manual', manual: true, manualEdit: true });
  assert.equal(yes.kind, 'image'); assert.equal(yes.capabilities.supportsEdit, true);
  assert.equal(yes.source, 'manual'); assert.deepEqual(yes.capabilities.qualities, []);
  const no = caps.normalizeModel('openai', { id: 'my-flux-kontext', source: 'manual', manual: true, manualEdit: false });
  assert.equal(no.capabilities.supportsEdit, false);
  assert.throws(() => caps.normalizeModel('openai', { id: 'bad model id with spaces' }), /模型 ID 格式不正确/);
});

test('capabilities: request params are sanitised against the selected model', () => {
  const gem = caps.normalizeModel('gemini', { id: 'gemini-2.5-flash-image' });
  const p = caps.sanitizeParams(gem, { ratio: '21:9', resolution: '4K', count: 99, quality: 'high', format: 'jpg', seed: '1234' });
  assert.equal(p.ratio, '21:9'); // custom ratios are allowed
  assert.equal(caps.sanitizeParams(gem, { ratio: '8:12' }).ratio, '8:12'); // numbers are preserved
  assert.equal(caps.sanitizeParams(gem, { ratio: '0:1' }).ratio, '1:1'); // invalid falls back
  assert.equal(p.resolution, '1K');
  assert.equal(p.count, 4);
  assert.equal(p.quality, null); assert.equal(p.format, null);
  assert.equal(p.seed, 1234);
  assert.equal(caps.sanitizeParams(gem, { seed: '12a34' }).seed, null);
  const gpt = caps.normalizeModel('openai', { id: 'gpt-image-1.5' });
  const q = caps.sanitizeParams(gpt, { ratio: '3:2', resolution: '4K', count: 2, quality: 'bogus', format: 'PNG', seed: '7' });
  assert.deepEqual(q, { ratio: '3:2', resolution: null, count: 2, quality: 'auto', format: 'png', seed: null });
  const gpt26 = caps.normalizeModel('openai', { id: 'gpt-image-2.6-sunburst' });
  assert.equal(caps.sanitizeParams(gpt26, { ratio: '3:2', resolution: '4K' }).resolution, '4K');
  assert.equal(caps.sanitizeParams(gpt26, { ratio: '3:2' }).resolution, '2K');
});

test('capabilities: text models are recognised for prompt roles (DeepSeek, OpenAI-compatible, Gemini)', () => {
  assert.equal(caps.normalizeModel('openai', { id: 'deepseek-chat' }).kind, 'text');
  assert.equal(caps.normalizeModel('openai', { id: 'deepseek-reasoner' }).kind, 'text');
  assert.equal(caps.normalizeModel('openai', { id: 'gpt-4o-mini' }).kind, 'text');
  assert.equal(caps.normalizeModel('openai', { id: 'gpt-6.3-astra' }).kind, 'text');
  assert.equal(caps.normalizeModel('openai', { id: 'gpt-6.3-astra' }).capabilities.vision, true);
  assert.equal(caps.normalizeModel('openai', { id: 'gpt-7-preview' }).kind, 'text');
  assert.equal(caps.normalizeModel('openai', { id: 'text-embedding-3-small' }).kind, 'other');
  assert.equal(caps.normalizeModel('gemini', { id: 'gemini-3.8-flash' }).kind, 'text');
  assert.equal(caps.normalizeModel('gemini', { id: 'gemini-3-pro-image' }).kind, 'image');
  // Relays may expose OpenAI-family chat models on their Gemini-compatible endpoint.
  assert.equal(caps.normalizeModel('gemini', { id: 'gpt-6.3-astra' }, { role: 'prompt' }).kind, 'text');
  assert.deepEqual(
    caps.normalizeLoadedModels('openai', [
      { id: 'gpt-6.3-astra' }, { id: 'gpt-image-2.6-sunburst' }, { id: 'deepseek-chat' }
    ], 'prompt').map(model => model.id).sort(),
    ['deepseek-chat', 'gpt-6.3-astra']
  );
  assert.deepEqual(
    caps.normalizeLoadedModels('gemini', [
      { id: 'gpt-6.3-astra' }, { id: 'gemini-3.8-flash' }, { id: 'text-embedding-3-small' }
    ], 'prompt').map(model => model.id).sort(),
    ['gemini-3.8-flash', 'gpt-6.3-astra']
  );
  // Loaded (remote) models must survive save / reopen sanitisation too.
  assert.deepEqual(
    caps.sanitizeModels('openai', [{ id: 'gpt-6.3-astra' }, { id: 'gpt-image-1.5' }], 'prompt').map(model => model.id),
    ['gpt-6.3-astra']
  );
  assert.deepEqual(
    caps.sanitizeModels('gemini', [{ id: 'gpt-6.3-astra' }, { id: 'gemini-3-pro-image' }], 'prompt').map(model => model.id),
    ['gpt-6.3-astra']
  );
  const manual = caps.normalizeModel('openai', { id: 'my-prompt-model', source: 'manual', manual: true }, { role: 'prompt' });
  assert.equal(manual.kind, 'text');
  const kept = caps.sanitizeModels('openai', [
    { id: 'gpt-image-1.5' }, { id: 'deepseek-chat', name: 'DeepSeek Chat' }, { id: 'dall-e-3' }
  ], 'prompt');
  assert.deepEqual(kept.map(model => model.id), ['deepseek-chat']);
});

test('OpenAI: list models filters to image-capable models and honours auth', async () => {
  requests.length = 0;
  const raw = await openai.listModels({ baseUrl: base + '/v1' }, 'test-openai-key');
  const models = caps.normalizeLoadedModels('openai', raw);
  assert.deepEqual(models.map(m => m.id).sort(), ['dall-e-3', 'gpt-image-1.5']);
  const promptModels = caps.normalizeLoadedModels('openai', raw, 'prompt');
  assert.deepEqual(promptModels.map(m => m.id).sort(), ['deepseek-chat', 'gpt-4o-mini']);
  await assert.rejects(() => openai.listModels({ baseUrl: base + '/v1' }, 'wrong-key'), err => err.status === 401);
  assert.equal(requests[0].headers.authorization, 'Bearer test-openai-key');
});

test('OpenAI: text-to-image calls official Images API with mapped size, quality, format', async () => {
  requests.length = 0;
  const result = await openai.generateImage({
    profile: { baseUrl: base + '/v1' }, apiKey: 'test-openai-key', modelId: 'gpt-image-1.5',
    prompt: '雨夜灯塔，电影感', params: { ratio: '3:2', count: 1, quality: 'high', format: 'webp', resolution: '4K' }, source: null
  });
  assert.equal(result.buffer.toString('base64'), PNG_B64);
  const request = requests.find(r => r.path === '/v1/images/generations');
  assert.ok(request); assert.equal(request.method, 'POST');
  const body = JSON.parse(request.body.toString('utf8'));
  assert.equal(body.model, 'gpt-image-1.5'); assert.equal(body.prompt, '雨夜灯塔，电影感');
  assert.equal(body.size, '1536x1024'); assert.equal(body.quality, 'high'); assert.equal(body.output_format, 'webp');
  assert.equal(body.n, 1); assert.equal(body.response_format, undefined);

  requests.length = 0;
  await openai.generateImage({
    profile: { baseUrl: base + '/v1' }, apiKey: 'test-openai-key', modelId: 'gpt-image-2.6-sunburst',
    prompt: '极光之夜', params: { ratio: '16:9', resolution: '4K', quality: 'max', format: 'png', count: 1 }
  });
  const hi = JSON.parse(requests.find(r => r.path === '/v1/images/generations').body.toString('utf8'));
  assert.equal(hi.size, '3840x2160'); assert.equal(hi.quality, 'max'); assert.equal(hi.output_format, 'png');
  requests.length = 0;
  await openai.generateImage({
    profile: { baseUrl: base + '/v1' }, apiKey: 'test-openai-key', modelId: 'gpt-image-2.6-sunburst',
    prompt: '暮色海岸', params: { ratio: '3:2', resolution: '4K', quality: 'high', format: 'png', count: 1 }
  });
  assert.equal(JSON.parse(requests[0].body.toString('utf8')).size, '3520x2336');
});

test('OpenAI: image editing uses multipart /images/edits and passes the reference', async () => {
  requests.length = 0;
  const result = await openai.generateImage({
    profile: { baseUrl: base + '/v1' }, apiKey: 'test-openai-key', modelId: 'gpt-image-1.5',
    prompt: '把背景换成初雪', params: { ratio: '1:1', quality: 'auto', format: 'png', count: 1 },
    source: { buffer: PNG_BUFFER, mime: 'image/png', name: 'reference.png' }
  });
  assert.equal(result.buffer.toString('base64'), PNG_B64);
  const request = requests.find(r => r.path === '/v1/images/edits');
  assert.ok(request);
  assert.match(request.headers['content-type'], /^multipart\/form-data; boundary=/);
  const multipart = request.body.toString('utf8');
  assert.ok(multipart.includes('把背景换成初雪'));
  assert.ok(multipart.includes('gpt-image-1.5'));
  assert.ok(multipart.includes('name="image"'));
  assert.ok(multipart.includes('filename="reference.png"'));
});

test('OpenAI: image editing accepts multiple reference images in order', async () => {
  requests.length = 0;
  await openai.generateImage({
    profile: { baseUrl: base + '/v1' }, apiKey: 'test-openai-key', modelId: 'gpt-image-1.5',
    prompt: '参考图二修改图一', params: { ratio: '4:5', count: 1 },
    sources: [
      { buffer: PNG_BUFFER, mime: 'image/png', name: 'first.png' },
      { buffer: PNG_BUFFER, mime: 'image/png', name: 'second.png' }
    ]
  });
  const request = requests.find(r => r.path === '/v1/images/edits');
  assert.ok(request);
  const multipart = request.body.toString('utf8');
  const imageFields = multipart.match(/name="image[^\"]*"/g) || [];
  assert.ok(imageFields.length >= 2, 'expected two image form fields, got ' + JSON.stringify(imageFields));
  assert.ok(multipart.includes('filename="first.png"'));
  assert.ok(multipart.includes('filename="second.png"'));
  assert.ok(multipart.includes('参考图共 2 张'));
  assert.ok(multipart.includes('参考图二修改图一'));
  // custom ratio 4:5 → 16px-aligned 1232x1536 size for OpenAI-compatible models
  const sizeField = multipart.match(/name="size"\r?\n\r?\n([^\r\n]+)/);
  assert.ok(sizeField && sizeField[1] === '1232x1536', 'custom size should be sent, got ' + JSON.stringify(sizeField));
});

test('OpenAI: DALL·E 3 uses b64 response format and does not allow edits', async () => {
  requests.length = 0;
  await openai.generateImage({
    profile: { baseUrl: base + '/v1' }, apiKey: 'test-openai-key', modelId: 'dall-e-3',
    prompt: '一只海鸟', params: { ratio: '16:9', quality: 'hd', count: 1 }, source: null
  });
  const body = JSON.parse(requests[0].body.toString('utf8'));
  assert.equal(body.size, '1792x1024'); assert.equal(body.quality, 'hd'); assert.equal(body.response_format, 'b64_json');
  await assert.rejects(() => openai.generateImage({
    profile: { baseUrl: base + '/v1' }, apiKey: 'test-openai-key', modelId: 'dall-e-3', prompt: 'edit', params: {},
    source: { buffer: PNG_BUFFER, mime: 'image/png', name: 'reference.png' }
  }), /仅支持文生图/);
});

test('OpenAI-compatible: refines prompts via chat completions and falls back to text-only for non-vision models', async () => {
  requests.length = 0;
  const result = await openai.refinePrompt({
    profile: { baseUrl: base + '/v1' }, apiKey: 'test-openai-key', modelId: 'deepseek-chat',
    prompt: '画一个雨夜灯塔', source: { buffer: PNG_BUFFER, mime: 'image/png', name: 'reference.png' }
  });
  assert.match(result.text, /优化后的提示词/);
  const chats = requests.filter(r => r.path === '/v1/chat/completions');
  assert.ok(chats.length >= 2);
  const first = JSON.parse(chats[0].body.toString('utf8'));
  assert.equal(first.model, 'deepseek-chat');
  assert.equal(first.messages[0].role, 'system');
  assert.match(first.messages[0].content, /保留原意/);
  assert.match(first.messages[0].content, /不要自行添加/);
  assert.ok(Array.isArray(first.messages[1].content));
  const final = JSON.parse(chats[chats.length - 1].body.toString('utf8'));
  assert.equal(typeof final.messages[1].content, 'string');
  assert.equal(final.messages[1].content, '画一个雨夜灯塔');
});

test('Gemini: list models returns known image models with friendly display names', async () => {
  requests.length = 0;
  const raw = await gemini.listModels({ baseUrl: base }, 'test-gemini-key');
  const models = caps.normalizeLoadedModels('gemini', raw);
  assert.deepEqual(models.map(m => m.id).sort(), ['gemini-2.5-flash-image', 'gemini-3-pro-image']);
  assert.equal(models.find(m => m.id === 'gemini-3-pro-image').recommended, true);
  const promptModels = caps.normalizeLoadedModels('gemini', raw, 'prompt');
  assert.deepEqual(promptModels.map(m => m.id), ['gemini-3.8-flash']);
  assert.equal(requests[0].path, '/v1beta/models');
});

test('Gemini: generateContent sends prompt, aspect ratio, resolution and extracts inline image', async () => {
  requests.length = 0;
  const result = await gemini.generateImage({
    profile: { baseUrl: base }, apiKey: 'test-gemini-key', modelId: 'gemini-3-pro-image',
    prompt: '月光下的海岸灯塔', params: { ratio: '16:9', resolution: '2K', count: 1 }, source: null
  });
  assert.equal(result.buffer.toString('base64'), PNG_B64);
  assert.match(result.mimeHint, /^image\/png/);
  const request = requests.find(r => r.path.includes('gemini-3-pro-image:generateContent'));
  assert.ok(request);
  const body = JSON.parse(request.body.toString('utf8'));
  assert.deepEqual(body.generationConfig.responseModalities, ['TEXT', 'IMAGE']);
  assert.equal(body.generationConfig.imageConfig.aspectRatio, '16:9');
  assert.equal(body.generationConfig.imageConfig.imageSize, '2K');
  assert.ok(body.contents[0].parts.some(part => part.text === '月光下的海岸灯塔'));
});

test('Gemini: image edit sends the reference as inlineData ahead of the prompt', async () => {
  requests.length = 0;
  await gemini.generateImage({
    profile: { baseUrl: base }, apiKey: 'test-gemini-key', modelId: 'gemini-3-pro-image',
    prompt: '把天空改成晚霞', params: { ratio: '3:2', resolution: '1K', count: 1 },
    source: { buffer: PNG_BUFFER, mime: 'image/png', name: 'reference.png' }
  });
  const request = requests.find(r => r.path.includes(':generateContent'));
  const body = JSON.parse(request.body.toString('utf8'));
  const parts = body.contents[0].parts;
  assert.ok(parts[0].inlineData || parts[0].inline_data, 'reference inline image should be present');
  assert.equal(parts[parts.length - 1].text, '把天空改成晚霞');
});

test('Gemini: multiple reference images are sent in order and labelled for the model', async () => {
  requests.length = 0;
  await gemini.generateImage({
    profile: { baseUrl: base }, apiKey: 'test-gemini-key', modelId: 'gemini-3-pro-image',
    prompt: '参考图二修改图一', params: { ratio: '4:5', resolution: '2K', count: 1 },
    sources: [
      { buffer: PNG_BUFFER, mime: 'image/png', name: 'first.png' },
      { buffer: PNG_BUFFER, mime: 'image/png', name: 'second.png' }
    ]
  });
  const request = requests.find(r => r.path.includes(':generateContent'));
  const body = JSON.parse(request.body.toString('utf8'));
  const parts = body.contents[0].parts;
  const imageParts = parts.filter(part => part.inlineData || part.inline_data);
  assert.equal(imageParts.length, 2);
  assert.equal(body.generationConfig.imageConfig.aspectRatio, '4:5');
  assert.ok(parts[parts.length - 1].text.includes('参考图共 2 张'));
  assert.ok(parts[parts.length - 1].text.includes('参考图二修改图一'));
});

test('Gemini: accepts a base URL already ending in /v1beta without doubling the version', async () => {
  requests.length = 0;
  await gemini.listModels({ baseUrl: base + '/v1beta' }, 'test-gemini-key');
  assert.equal(requests[0].path, '/v1beta/models');
});

test('Gemini: refines prompts with a text model via generateContent', async () => {
  requests.length = 0;
  const result = await gemini.refinePrompt({
    profile: { baseUrl: base }, apiKey: 'test-gemini-key', modelId: 'gemini-3.8-flash',
    prompt: '画一个雨夜灯塔', source: null
  });
  assert.match(result.text, /优化后的提示词/);
  const request = requests.find(r => r.path.includes('gemini-3.8-flash:generateContent'));
  assert.ok(request);
  const body = JSON.parse(request.body.toString('utf8'));
  assert.ok(JSON.stringify(body).includes('只输出最终提示词'));
});

test('Anthropic: lists models and refines a prompt with text blocks', async () => {
  requests.length = 0;
  const raw = await anthropic.listModels({ baseUrl: base }, 'test-ant-key');
  assert.deepEqual(raw.map(m => m.id).sort(), ['claude-haiku-latest', 'claude-sonnet-latest']);
  assert.equal(requests[0].headers['x-api-key'], 'test-ant-key');

  requests.length = 0;
  const result = await anthropic.refinePrompt({
    profile: { baseUrl: base }, apiKey: 'test-ant-key', modelId: 'claude-sonnet-latest',
    prompt: '画一个雨夜灯塔', source: { buffer: PNG_BUFFER, mime: 'image/png', name: 'reference.png' }
  });
  assert.match(result.text, /优化后的提示词/);
  const request = requests.find(r => r.path === '/v1/messages');
  assert.ok(request);
  const body = JSON.parse(request.body.toString('utf8'));
  assert.equal(body.model, 'claude-sonnet-latest');
  assert.ok(Array.isArray(body.messages[0].content));
  assert.equal(body.messages[0].content[0].type, 'image');
  assert.equal(body.messages[0].content[0].source.type, 'base64');
  assert.equal(body.messages[0].content[1].text, '画一个雨夜灯塔');
  assert.match(body.system, /只输出最终提示词/);
  assert.match(body.system, /保留原意/);
});

test('prompt modes: dedicated system prompts, custom instruction, validation and limits', () => {
  const polish = resolveRefineMode('polish', '');
  const enrich = resolveRefineMode('enrich', '');
  const concise = resolveRefineMode('concise', '');
  const english = resolveRefineMode('english', '');
  assert.ok(polish.systemPrompt.includes('保留原意'));
  assert.ok(polish.systemPrompt.includes('不要自行添加'));
  assert.ok(polish.systemPrompt.includes('原文是不可变更的规格'));
  assert.ok(polish.systemPrompt.includes('零新增'));
  assert.ok(polish.systemPrompt.includes('自检后输出'));
  assert.ok(polish.systemPrompt.includes('参考图一 / 参考图二'));
  assert.ok(enrich.systemPrompt.includes('扩写'));
  assert.ok(enrich.systemPrompt.includes('原文优先'));
  assert.ok(enrich.systemPrompt.includes('只扩写留白'));
  assert.ok(!enrich.systemPrompt.includes('尽量不超过 200 字'));
  assert.ok(concise.systemPrompt.includes('精简'));
  assert.ok(concise.systemPrompt.includes('必须逐项保留'));
  assert.ok(english.systemPrompt.includes('英文'));
  assert.ok(english.systemPrompt.includes('原文是不可变更的规格'));
  assert.ok(english.systemPrompt.includes('不要新增或删减实质内容'));
  assert.notEqual(polish.systemPrompt, enrich.systemPrompt);
  assert.notEqual(enrich.temperature, polish.temperature);
  assert.ok(polish.temperature <= 0.15, 'strict polish should use a low temperature');
  assert.ok(concise.temperature <= 0.1, 'condensing should use a low temperature');
  assert.ok(english.temperature <= 0.2, 'faithful translation should use a low temperature');
  assert.equal(polish.id, 'polish');
  assert.equal(normalizePromptMode('unknown-mode'), 'polish');
  assert.equal(normalizePromptMode(null), 'polish');
  assert.equal(normalizePromptMode('ENRICH'), 'enrich');
  assert.equal(normalizeInstruction('  a   b  '), 'a b');
  assert.equal(normalizeInstruction('x'.repeat(500)).length, 200);

  const custom = resolveRefineMode('custom', '更偏日系胶片，保留人物不变');
  assert.equal(custom.id, 'custom');
  assert.ok(custom.systemPrompt.includes('不得擅自添加'));
  assert.match(custom.systemPrompt, /更偏日系胶片，保留人物不变/);
  assert.match(custom.systemPrompt, /用户优化要求/);
  assert.throws(() => resolveRefineMode('custom', '   '), /优化要求/);

  // Agent stages are internal modes: resolvable by the orchestrator, never
  // offered as user-facing pill choices.
  assert.equal(PROMPT_MODE_IDS.includes('agent-plan'), false);
  assert.equal(PROMPT_MODE_IDS.length, 5);
  const planMode = resolveRefineMode('agent-plan', '');
  assert.equal(planMode.id, 'agent-plan');
  assert.equal(planMode.temperature, 0.1);
  assert.match(planMode.systemPrompt, /mustKeep/);
  assert.match(planMode.systemPrompt, /questions/);
  const draftMode = resolveRefineMode('agent-draft', '');
  assert.match(draftMode.systemPrompt, /「起草」步骤/);
  assert.match(draftMode.systemPrompt, /只输出最终提示词/);
  const checkMode = resolveRefineMode('agent-check', '');
  assert.equal(checkMode.temperature, 0);
  assert.match(checkMode.systemPrompt, /passed/);
  const reviseMode = resolveRefineMode('agent-revise', '');
  assert.match(reviseMode.systemPrompt, /「修订」步骤/);
  const followupMode = resolveRefineMode('agent-followup', '');
  assert.match(followupMode.systemPrompt, /「按要求修改」步骤/);
  for (const id of ['agent-plan', 'agent-draft', 'agent-check', 'agent-revise', 'agent-followup']) {
    const stagePrompt = resolveRefineMode(id, '').systemPrompt;
    assert.match(stagePrompt, /图像生成 \/ 图像编辑模型/, id + ' must know the prompt is for image generation');
  }
  assert.match(draftMode.systemPrompt, /用户会把你的输出直接交给图像生成/);
  assert.match(draftMode.systemPrompt, /不是聊天问题/);
});

test('OpenAI-compatible: prompt optimization streams deltas and honours the selected mode', async () => {
  requests.length = 0;
  const deltas = [];
  const reasoning = [];
  const result = await openai.refinePrompt({
    profile: { baseUrl: base + '/v1' }, apiKey: 'test-openai-key', modelId: 'deepseek-chat',
    prompt: '画一个雨夜灯塔', mode: 'enrich',
    onDelta: delta => deltas.push(delta),
    onReasoning: delta => reasoning.push(delta)
  });
  assert.deepEqual(deltas, ['雨夜灯塔，', '电影感构图。']);
  assert.deepEqual(reasoning, ['先理解画面，']);
  assert.equal(result.text, '雨夜灯塔，电影感构图。');
  assert.equal(result.mode, 'enrich');
  const chats = requests.filter(r => r.path === '/v1/chat/completions');
  const first = JSON.parse(chats[0].body.toString('utf8'));
  assert.equal(first.stream, true);
  assert.match(first.messages[0].content, /扩写/);
  assert.equal(first.temperature, 0.55);
});

test('OpenAI-compatible: custom mode transmits the user instruction inside the fixed template', async () => {
  requests.length = 0;
  await openai.refinePrompt({
    profile: { baseUrl: base + '/v1' }, apiKey: 'test-openai-key', modelId: 'deepseek-chat',
    prompt: '雨夜灯塔', mode: 'custom', instruction: '改成水彩风'
  });
  const chat = JSON.parse(requests.filter(r => r.path === '/v1/chat/completions')[0].body.toString('utf8'));
  assert.match(chat.messages[0].content, /用户优化要求：改成水彩风/);
  assert.equal(chat.stream, undefined);
});

test('Gemini: prompt optimization streams via streamGenerateContent with the mode prompt', async () => {
  requests.length = 0;
  const deltas = [];
  const reasoning = [];
  const result = await gemini.refinePrompt({
    profile: { baseUrl: base }, apiKey: 'test-gemini-key', modelId: 'gemini-3.8-flash',
    prompt: '画一个雨夜灯塔', mode: 'concise',
    onDelta: delta => deltas.push(delta),
    onReasoning: delta => reasoning.push(delta)
  });
  assert.deepEqual(deltas, ['雨夜灯塔，', '电影感构图。']);
  assert.deepEqual(reasoning, ['先想构图。']);
  assert.equal(result.text, '雨夜灯塔，电影感构图。');
  assert.equal(result.mode, 'concise');
  const request = requests.find(r => r.path.includes('gemini-3.8-flash:streamGenerateContent'));
  assert.ok(request);
  const body = JSON.parse(request.body.toString('utf8'));
  assert.ok(JSON.stringify(body).includes('精简'));
  assert.equal(body.generationConfig.temperature, 0.1);
  assert.equal(body.generationConfig.maxOutputTokens, 800);
});

test('Anthropic: prompt optimization streams text_delta events and honours the selected mode', async () => {
  requests.length = 0;
  const deltas = [];
  const reasoning = [];
  const result = await anthropic.refinePrompt({
    profile: { baseUrl: base }, apiKey: 'test-ant-key', modelId: 'claude-sonnet-latest',
    prompt: '画一个雨夜灯塔', mode: 'english',
    onDelta: delta => deltas.push(delta),
    onReasoning: delta => reasoning.push(delta)
  });
  assert.deepEqual(deltas, ['雨夜灯塔，', '电影感构图。']);
  assert.deepEqual(reasoning, ['先想构图。']);
  assert.equal(result.text, '雨夜灯塔，电影感构图。');
  assert.equal(result.mode, 'english');
  const request = requests.find(r => r.path === '/v1/messages');
  assert.ok(request);
  const body = JSON.parse(request.body.toString('utf8'));
  assert.equal(body.stream, true);
  assert.match(body.system, /英文/);
  assert.equal(body.max_tokens, 1400);
});

test('thinking levels: normalized value maps to each protocol, auto stays omitted', () => {
  assert.deepEqual(thinking.THINKING_LEVELS, ['auto', 'low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(thinking.normalizeThinkingLevel('HIGH'), 'high');
  assert.equal(thinking.normalizeThinkingLevel('bogus'), 'auto');
  assert.equal(thinking.normalizeThinkingLevel(null), 'auto');
  assert.equal(thinking.openAIReasoningEffort('auto'), null);
  assert.equal(thinking.openAIReasoningEffort('low'), 'low');
  assert.equal(thinking.openAIReasoningEffort('xhigh'), 'xhigh');
  assert.equal(thinking.openAIReasoningEffort('max'), 'max');
  assert.deepEqual(thinking.geminiThinkingConfig('gemini-3.8-flash', 'medium'), { thinkingLevel: 'medium' });
  assert.deepEqual(thinking.geminiThinkingConfig('gemini-3.8-flash', 'xhigh'), { thinkingLevel: 'xhigh' });
  assert.deepEqual(thinking.geminiThinkingConfig('gemini-3.8-flash', 'max'), { thinkingLevel: 'xhigh' });
  assert.deepEqual(thinking.geminiThinkingConfig('gemini-2.5-flash', 'low'), { thinkingBudget: 1024 });
  assert.deepEqual(thinking.geminiThinkingConfig('gemini-2.5-flash', 'xhigh'), { thinkingBudget: 12288 });
  assert.equal(thinking.geminiThinkingConfig('gemini-2.5-flash', 'auto'), null);
  assert.equal(thinking.anthropicOutputConfig('auto'), null);
  assert.deepEqual(thinking.anthropicOutputConfig('high'), { effort: 'high' });
});

test('thinking levels and custom base prompts reach the three provider request bodies', async () => {
  const thinking = require('../src/main/thinking.js');
  const override = 'CUSTOM AGENT DRAFT PROMPT — 只输出最终提示词';
  const overrides = { 'agent-draft': override };

  requests.length = 0;
  await openai.refinePrompt({
    profile: { baseUrl: base + '/v1' }, apiKey: 'test-openai-key', modelId: 'deepseek-chat',
    prompt: '画一个雨夜灯塔', mode: 'agent-draft', thinkingLevel: 'high', promptOverrides: overrides
  });
  let body = JSON.parse(requests.filter(r => r.path === '/v1/chat/completions').pop().body.toString('utf8'));
  assert.equal(body.messages[0].content, override);
  assert.equal(body.reasoning_effort, 'high');

  requests.length = 0;
  await openai.refinePrompt({
    profile: { baseUrl: base + '/v1' }, apiKey: 'test-openai-key', modelId: 'deepseek-chat',
    prompt: '画一个雨夜灯塔', mode: 'agent-draft', thinkingLevel: 'auto'
  });
  body = JSON.parse(requests.filter(r => r.path === '/v1/chat/completions').pop().body.toString('utf8'));
  assert.equal(Object.prototype.hasOwnProperty.call(body, 'reasoning_effort'), false);

  requests.length = 0;
  await gemini.refinePrompt({
    profile: { baseUrl: base }, apiKey: 'test-gemini-key', modelId: 'gemini-3.8-flash',
    prompt: '画一个雨夜灯塔', mode: 'agent-draft', thinkingLevel: 'medium', promptOverrides: overrides
  });
  body = JSON.parse(requests.find(r => r.path.endsWith(':generateContent')).body.toString('utf8'));
  assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, 'medium');
  assert.ok(JSON.stringify(body.systemInstruction).includes(override));

  requests.length = 0;
  await gemini.refinePrompt({
    profile: { baseUrl: base }, apiKey: 'test-gemini-key', modelId: 'gemini-2.5-flash',
    prompt: '画一个雨夜灯塔', mode: 'agent-draft', thinkingLevel: 'low'
  });
  body = JSON.parse(requests.find(r => r.path.endsWith(':generateContent')).body.toString('utf8'));
  assert.equal(body.generationConfig.thinkingConfig.thinkingBudget, 1024);

  requests.length = 0;
  await anthropic.refinePrompt({
    profile: { baseUrl: base }, apiKey: 'test-ant-key', modelId: 'claude-sonnet-latest',
    prompt: '画一个雨夜灯塔', mode: 'agent-draft', thinkingLevel: 'low', promptOverrides: overrides
  });
  body = JSON.parse(requests.find(r => r.path === '/v1/messages').body.toString('utf8'));
  assert.deepEqual(body.output_config, { effort: 'low' });
  assert.equal(body.system, override);
});

test('friendlyError: safe, useful Chinese messages and never leaks API keys', () => {
  const err = new Error('401 Incorrect API key provided: sk-super-secret-key-123');
  err.status = 401;
  const message = friendlyError(err, 'openai', 'generate', 'sk-super-secret-key-123');
  assert.match(message, /鉴权失败/);
  assert.ok(!message.includes('super-secret'));

  const quota = new Error('You exceeded your current quota'); quota.status = 429;
  assert.match(friendlyError(quota, 'gemini', 'generate', 'abc'), /429/);

  const bad = new Error('invalid model'); bad.status = 400;
  assert.match(friendlyError(bad, 'openai', 'generate', 'abc'), /请求被接口拒绝/);

  assert.equal(friendlyError({ isUserError: true, message: '自定义提示' }, 'openai', 'generate'), '自定义提示');
});
