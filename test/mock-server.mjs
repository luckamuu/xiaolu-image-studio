/**
 * Local mock of the official OpenAI Images, Gemini generateContent and
 * Anthropic Messages APIs. Used only by the automated Electron integration
 * check; the desktop app points its Base URLs here through the real UI.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.join(here, 'fixtures');
const fixtureNames = ['dusk.png', 'night.png', 'aurora.png'];
const fixtures = fixtureNames.map(name => fs.readFileSync(path.join(fixturesDir, name)).toString('base64'));
const uploadB64 = fs.readFileSync(path.join(fixturesDir, 'upload.png')).toString('base64');
const PORT = Number(process.env.MOCK_PORT || 9901);
const KEYS = { openai: 'mock-openai-key', gemini: 'mock-gemini-key', anthropic: 'mock-ant-key' };
const REFINED = '雨夜的海边灯塔，暖金色窗光穿透薄雾，深蓝与青色冷暖对比，电影感构图，细节丰富。';
const REFINED_PARTS = [REFINED.slice(0, 22), REFINED.slice(22)];

function openAIUserText(body) {
  const messages = body && Array.isArray(body.messages) ? body.messages : [];
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'user') continue;
    const content = messages[i].content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) return content.filter(part => part && part.type === 'text').map(part => part.text || '').join('\n');
  }
  return '';
}

function openAIAgentStage(body) {
  const messages = body && Array.isArray(body.messages) ? body.messages : [];
  const system = messages.filter(message => message.role === 'system')
    .map(message => typeof message.content === 'string' ? message.content : '')
    .join('\n');
  if (system.includes('基准提示词维护工程师')) return 'upgrade';
  if (system.includes('「理解与提取」步骤')) return 'plan';
  if (system.includes('「保真核对」步骤')) return 'check';
  if (system.includes('「修订」步骤')) return 'revise';
  if (system.includes('「按要求修改」步骤')) return 'followup';
  if (system.includes('「起草」步骤')) return 'draft';
  return '';
}

function openAIAgentReply(stage, userText) {
  if (stage === 'plan') {
    const asking = userText.includes('改一下它');
    return JSON.stringify({
      summary: '雨夜的海边灯塔，暖金色窗光，薄雾与冷暖对比。',
      mustKeep: ['雨夜的海边灯塔', '暖金色窗光', '薄雾', '深蓝与青色冷暖对比'],
      constraints: ['只改表达，不添加原文没有的元素', '保留原意'],
      questions: asking ? ['“它”指的是哪一张参考图或哪一个对象？'] : []
    });
  }
  if (stage === 'draft') {
    if (userText.includes('【模拟修订】')) return '模拟修订草稿：一只白猫坐在窗台。';
    return REFINED;
  }
  if (stage === 'check') {
    const failed = userText.includes('模拟修订草稿') && !userText.includes('模拟修订修订版');
    return JSON.stringify(failed
      ? { passed: false, issues: ['新增了原文没有的“草稿”内容'], summary: '发现问题，需要修订' }
      : { passed: true, issues: [], summary: '核对通过' });
  }
  if (stage === 'revise') return '模拟修订修订版：一只白猫坐在窗台。';
  if (stage === 'followup') return '后续修订版：雨夜的海边灯塔，暖金色窗光照亮薄雾。';
  if (stage === 'upgrade') {
    return JSON.stringify({
      assessment: '模拟评估：已加强生图输出格式与保真约束',
      problems: ['需要更明确地要求只输出最终提示词'],
      upgraded: '你是「小鹿绘境」提示词润色 Agent 的「起草」步骤。E2E 升级基准提示词：用户会把你的输出直接交给图像生成 / 图像编辑模型，只输出最终提示词。'
    });
  }
  return REFINED;
}

function splitAgentParts(text) {
  const mid = Math.max(1, Math.ceil(text.length / 2));
  return [text.slice(0, mid), text.slice(mid)].filter(Boolean);
}

let requests = [];
let imageCounter = 0;
let messageCounter = 0;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const IMAGE_DELAY = Math.min(20000, Math.max(50, Number(process.env.MOCK_IMAGE_DELAY_MS || 220)));

function redact(value, depth = 0) {
  if (depth > 8) return value;
  if (Array.isArray(value)) return value.map(item => redact(item, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (typeof val === 'string' && val.length > 180 && /^(data|imageBytes|bytesBase64Encoded|b64_json)$/i.test(key)) {
        out[key] = `<base64:${val.length} chars>`;
      } else {
        out[key] = redact(val, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function nextImage() {
  return fixtures[imageCounter++ % fixtures.length];
}

function openaiAuthOk(req) { return req.headers.authorization === `Bearer ${KEYS.openai}`; }
function anthropicAuthOk(req) { return req.headers['x-api-key'] === KEYS.anthropic || req.headers.authorization === `Bearer ${KEYS.anthropic}`; }
function geminiAuthOk(req, url) {
  const key = req.headers['x-goog-api-key'] || url.searchParams.get('key');
  return key === KEYS.gemini;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = url.pathname;
  if (req.method === 'GET' && p === '/__log') return sendJson(res, 200, { requests, imageCounter, messageCounter });
  if (req.method === 'POST' && p === '/__reset') {
    requests = []; imageCounter = 0; messageCounter = 0;
    return sendJson(res, 200, { ok: true });
  }
  if (req.method === 'GET' && p === '/__health') return sendJson(res, 200, { ok: true, port: PORT, fixtures: fixtureNames });

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks);
  const contentType = String(req.headers['content-type'] || '');
  let jsonBody = null;
  if (contentType.includes('application/json') && raw.length) {
    try { jsonBody = JSON.parse(raw.toString('utf8')); } catch { jsonBody = null; }
  }
  const entry = {
    method: req.method, path: p, contentType: contentType.split(';')[0], request: jsonBody ? redact(jsonBody) : null,
    bodyBytes: raw.length
  };
  if (contentType.includes('multipart/form-data')) {
    const text = raw.toString('utf8');
    entry.multipart = {
      hasPrompt: text.includes('把背景换成'),
      hasReferenceImage: text.includes('name="image"'),
      hasModel: text.includes('gpt-image-1.5'),
      promptSnippet: (text.match(/name="prompt"\r?\n\r?\n([^\r\n]+)/) || [])[1] || null,
      imageFieldCount: (text.match(/name="image(?:\[\])?"/g) || []).length,
      filenames: (text.match(/filename="([^"]+)"/g) || []),
      size: (text.match(/name="size"\r?\n\r?\n([^\r\n]+)/) || [])[1] || null
    };
  }
  requests.push(entry);

  try {
    /* ---------------- OpenAI-compatible ---------------- */
    if (p === '/openai/v1/models' && req.method === 'GET') {
      if (!openaiAuthOk(req)) return sendJson(res, 401, { error: { message: 'Incorrect API key provided: sk-mock...wrong', type: 'invalid_request_error' } });
      return sendJson(res, 200, { object: 'list', data: [
        { id: 'gpt-image-1.5', object: 'model', created: 1, owned_by: 'mock' },
        { id: 'gpt-image-1', object: 'model', created: 1, owned_by: 'mock' },
        { id: 'dall-e-3', object: 'model', created: 1, owned_by: 'mock' },
        { id: 'gpt-4o-mini', object: 'model', created: 1, owned_by: 'mock' },
        { id: 'gpt-6.3-astra', object: 'model', created: 1, owned_by: 'mock' },
        { id: 'deepseek-chat', object: 'model', created: 1, owned_by: 'mock' }
      ] });
    }
    if (p === '/openai/v1/chat/completions' && req.method === 'POST') {
      if (!openaiAuthOk(req)) return sendJson(res, 401, { error: { message: 'Incorrect API key provided: sk-mock...wrong', type: 'invalid_request_error' } });
      const messages = jsonBody && Array.isArray(jsonBody.messages) ? jsonBody.messages : [];
      const hasImage = messages.some(message => Array.isArray(message.content) && message.content.some(part => part.type === 'image_url'));
      if (hasImage) return sendJson(res, 400, { error: { message: 'image_url is not supported by this model', type: 'invalid_request_error' } });
      const agentStage = openAIAgentStage(jsonBody);
      const agentText = agentStage ? openAIAgentReply(agentStage, openAIUserText(jsonBody)) : null;
      const agentParts = agentText ? splitAgentParts(agentText) : REFINED_PARTS;
      if (jsonBody && jsonBody.stream === true) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        // Reasoning models stream their chain of thought before the answer.
        res.write('data: ' + JSON.stringify({ id: 'chatcmpl_mock_stream', object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: jsonBody.model || 'mock-text', choices: [{ index: 0, delta: { role: 'assistant', reasoning_content: '先理解画面，' }, finish_reason: null }] }) + '\n\n');
        await delay(160);
        for (const part of agentParts) {
          res.write('data: ' + JSON.stringify({ id: 'chatcmpl_mock_stream', object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: jsonBody.model || 'mock-text', choices: [{ index: 0, delta: { content: part }, finish_reason: null }] }) + '\n\n');
          await delay(40);
        }
        res.write('data: ' + JSON.stringify({ id: 'chatcmpl_mock_stream', object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: jsonBody.model || 'mock-text', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }) + '\n\n');
        res.write('data: [DONE]\n\n');
        messageCounter++;
        res.end();
        return;
      }
      await delay(120);
      messageCounter++;
      return sendJson(res, 200, {
        id: 'chatcmpl_mock_' + messageCounter, object: 'chat.completion', created: Math.floor(Date.now() / 1000),
        model: (jsonBody && jsonBody.model) || 'mock-text',
        choices: [{ index: 0, message: { role: 'assistant', content: agentText || REFINED }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 21, completion_tokens: 36, total_tokens: 57 }
      });
    }
    if ((p === '/openai/v1/images/generations' || p === '/openai/v1/images/edits') && req.method === 'POST') {
      if (!openaiAuthOk(req)) return sendJson(res, 401, { error: { message: 'Incorrect API key provided: sk-mock...wrong', type: 'invalid_request_error' } });
      await delay(IMAGE_DELAY);
      entry.responseImage = fixtureNames[imageCounter % fixtureNames.length];
      return sendJson(res, 200, { created: Math.floor(Date.now() / 1000), data: [{ b64_json: nextImage() }] });
    }
    if (p.startsWith('/openai/') && req.method === 'GET') {
      return sendJson(res, 404, { error: { message: 'not found: ' + p } });
    }

    /* ---------------- Gemini ---------------- */
    const geminiPrefix = '/gemini/';
    if (p.startsWith(geminiPrefix)) {
      const remainder = p.slice(geminiPrefix.length);
      if (req.method === 'GET' && /^v1(?:beta)?\/models$/.test(remainder)) {
        if (!geminiAuthOk(req, url)) return sendJson(res, 401, { error: { code: 401, message: 'API key not valid. Please pass a valid API key.', status: 'UNAUTHENTICATED' } });
        return sendJson(res, 200, { models: [
          { name: 'models/gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', supportedActions: ['generateContent'] },
          { name: 'models/gpt-6.3-astra', displayName: 'GPT-6.3 Astra', supportedActions: ['generateContent'] },
          { name: 'models/gemini-2.5-flash-image', displayName: 'Gemini 2.5 Flash Image', supportedActions: ['generateContent'] },
          { name: 'models/gemini-3-pro-image', displayName: 'Gemini 3 Pro Image', supportedActions: ['generateContent'] },
          { name: 'models/imagen-4.0-generate-001', displayName: 'Imagen 4', supportedActions: ['predict'] }
        ] });
      }
      if (req.method === 'POST' && /^v1(?:beta)?\/models\/[^:]+:generateContent$/.test(remainder)) {
        if (!geminiAuthOk(req, url)) return sendJson(res, 401, { error: { code: 401, message: 'API key not valid. Please pass a valid API key.', status: 'UNAUTHENTICATED' } });
        const model = decodeURIComponent(remainder.split('/')[2].replace(/:generateContent$/, ''));
        if (!/image|nano[-_ ]?banana/i.test(model)) {
          await delay(200);
          messageCounter++;
          return sendJson(res, 200, {
            candidates: [{ content: { role: 'model', parts: [{ text: REFINED }] }, finishReason: 'STOP', index: 0 }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20, totalTokenCount: 30 },
            modelVersion: model
          });
        }
        await delay(IMAGE_DELAY);
        entry.responseImage = fixtureNames[imageCounter % fixtureNames.length];
        const image = nextImage();
        return sendJson(res, 200, {
          candidates: [{ content: { role: 'model', parts: [
            { text: 'mock image generated' },
            { inlineData: { mimeType: 'image/png', data: image } }
          ] }, finishReason: 'STOP', index: 0 }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20, totalTokenCount: 30 },
          modelVersion: model
        });
      }
      if (req.method === 'POST' && /^v1(?:beta)?\/models\/[^:]+:streamGenerateContent$/.test(remainder)) {
        if (!geminiAuthOk(req, url)) return sendJson(res, 401, { error: { code: 401, message: 'API key not valid. Please pass a valid API key.', status: 'UNAUTHENTICATED' } });
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        for (const part of REFINED_PARTS) {
          res.write('data: ' + JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: part }] }, index: 0 }] }) + '\n\n');
          await delay(40);
        }
        res.write('data: ' + JSON.stringify({ candidates: [{ content: { role: 'model', parts: [] }, finishReason: 'STOP', index: 0 }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20, totalTokenCount: 30 } }) + '\n\n');
        messageCounter++;
        res.end();
        return;
      }
      return sendJson(res, 404, { error: { code: 404, message: 'not found: ' + p, status: 'NOT_FOUND' } });
    }

    /* ---------------- Anthropic ---------------- */
    if (p === '/anthropic/v1/models' && req.method === 'GET') {
      if (!anthropicAuthOk(req)) return sendJson(res, 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
      return sendJson(res, 200, {
        data: [
          { id: 'claude-sonnet-latest', type: 'model', display_name: 'Claude Sonnet', created_at: '2026-01-01T00:00:00Z' },
          { id: 'claude-haiku-latest', type: 'model', display_name: 'Claude Haiku', created_at: '2026-01-01T00:00:00Z' }
        ], has_more: false, first_id: 'claude-sonnet-latest', last_id: 'claude-haiku-latest'
      });
    }
    if (p === '/anthropic/v1/messages' && req.method === 'POST') {
      if (!anthropicAuthOk(req)) return sendJson(res, 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
      if (jsonBody && jsonBody.stream === true) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        const event = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
        event('message_start', { type: 'message_start', message: { id: 'msg_mock_stream', type: 'message', role: 'assistant', model: jsonBody.model || 'claude-sonnet-latest', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 21, output_tokens: 0 } } });
        event('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
        for (const part of REFINED_PARTS) {
          event('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: part } });
          await delay(40);
        }
        event('content_block_stop', { type: 'content_block_stop', index: 0 });
        event('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 36 } });
        event('message_stop', { type: 'message_stop' });
        messageCounter++;
        res.end();
        return;
      }
      await delay(280);
      messageCounter++;
      return sendJson(res, 200, {
        id: 'msg_mock_' + messageCounter, type: 'message', role: 'assistant', model: (jsonBody && jsonBody.model) || 'claude-sonnet-latest',
        content: [{ type: 'text', text: REFINED }], stop_reason: 'end_turn', stop_sequence: null,
        usage: { input_tokens: 21, output_tokens: 36 }
      });
    }
    if (p.startsWith('/anthropic/')) return sendJson(res, 404, { type: 'error', error: { type: 'not_found_error', message: 'not found: ' + p } });

    return sendJson(res, 404, { error: { message: 'not found: ' + p } });
  } catch (error) {
    console.error('[mock-server] handler error', error);
    return sendJson(res, 500, { error: { message: String(error && error.message || error) } });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`mock provider server listening on http://127.0.0.1:${PORT} (openai=/openai/v1, gemini=/gemini, anthropic=/anthropic)`);
});
