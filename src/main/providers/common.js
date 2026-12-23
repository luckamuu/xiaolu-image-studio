'use strict';

class UserError extends Error {
  constructor(message, code = 'USER_ERROR') {
    super(message);
    this.name = 'UserError';
    this.code = code;
    this.isUserError = true;
  }
}

function cleanDetail(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

function sanitizeText(text, apiKey) {
  let result = String(text || '');
  if (apiKey && apiKey.length >= 4) result = result.split(apiKey).join('[已隐藏密钥]');
  result = result.replace(/\b(?:sk-[A-Za-z0-9_\-]{6,}|AIza[0-9A-Za-z_\-]{6,}|sk-ant-[A-Za-z0-9_\-]{6,})\b/g, '[已隐藏密钥]');
  return result;
}

function extractDetail(error, apiKey) {
  let detail = '';
  if (error && typeof error === 'object') {
    detail = (error.error && (error.error.message || (error.error.error && error.error.error.message))) || error.message || '';
  }
  if (!detail) detail = String(error || '');
  detail = cleanDetail(detail);
  if (detail.startsWith('{')) {
    try {
      const parsed = JSON.parse(detail);
      detail = cleanDetail(parsed.error?.message || parsed.error?.error?.message || parsed.message || detail);
    } catch { /* keep raw text */ }
  }
  detail = sanitizeText(detail, apiKey);
  if (detail.length > 420) detail = detail.slice(0, 417) + '…';
  return detail || '未知错误';
}

function statusOf(error) {
  const candidate = Number(error && (error.status ?? error.statusCode ?? error.code));
  return Number.isFinite(candidate) ? candidate : null;
}

/**
 * Turn SDK/network failures into concise Chinese messages without ever
 * including the API key or a raw request dump.
 */
function friendlyError(error, provider, stage = 'generate', apiKey = '') {
  if (error && error.isUserError) return error.message;
  const status = statusOf(error);
  const detail = extractDetail(error, apiKey);
  const providerName = provider === 'gemini' ? 'Gemini' : provider === 'anthropic' ? 'Claude' : 'OpenAI';
  const prefix = stage === 'models' ? '加载模型失败' : stage === 'refine' ? '提示词润色失败' : '生成失败';

  if (status === 401) return `${prefix}：鉴权失败 (401)，请检查 ${providerName} 的 API Key 是否正确。`;
  if (status === 403) return `${prefix}：没有访问权限 (403)，请检查 Key 权限、模型权限或账户额度。`;
  if (status === 404) {
    return stage === 'models'
      ? `${prefix}：接口地址或模型列表不存在 (404)，请检查 Base URL 和接口协议是否正确。`
      : `${prefix}：接口或模型不存在 (404)，请检查 Base URL、协议类型和模型 ID。`;
  }
  if (status === 429) return `${prefix}：请求过于频繁或额度不足 (429)。${detail ? ' ' + detail : ''}`;
  if (status === 400 || status === 422) return `${prefix}：请求被接口拒绝 (${status})。${detail}`;
  if (status && status >= 500) return `${prefix}：供应商服务暂时不可用 (${status})。${detail}`;
  if (/timeout|timed out|ETIMEDOUT|ABORT_ERR/i.test(detail)) return `${prefix}：请求超时，请稍后重试或检查网络与代理。`;
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|fetch failed|Connection error|network/i.test(detail)) {
    return `${prefix}：无法连接到接口，请检查 Base URL、网络或代理设置。${detail ? ' ' + detail : ''}`;
  }
  return `${prefix}：${detail}`;
}

function isImageMime(mime) {
  return /^image\/(png|jpe?g|webp)$/i.test(String(mime || ''));
}

/** Accept the new `sources` array and the old single `source` field. */
function toSourceList(source, sources) {
  if (Array.isArray(sources)) return sources.filter(Boolean);
  return source ? [source] : [];
}

const REFINE_SYSTEM = [
  '你是「小鹿绘境」的提示词润色助手。你的任务是让用户的提示词更清楚、更容易执行，而不是替用户重新设计画面。',
  '必须遵守：',
  '1. 保留原意：完整保留用户的主体、动作、场景、光线、风格，以及所有“保持 / 不要改 / 只修改”的要求。润色只改措辞和结构，不得自行新增、删减或改写实质内容。',
  '2. 局部修改要克制：如果用户是在编辑已有图片（例如去掉某个物体），只把要修改的地方和“其余保持不变”说清楚；不要顺带改变构图、姿态、五官、服装、配色、氛围或画幅方向。',
  '3. 参考图只用来理解修改对象，不要凭空猜测或把画面转写成冗长描述；看不清的细节不要写。',
  '4. 只有用户明确要求“丰富 / 展开 / 更有创意”时，才可以补充原意范围内的细节；否则保守润色，不要自行添加“电影感、雾气、特定光线、竖幅”等用户没提出的设定。',
  '5. 画面比例由应用的参数控制，提示词里不要添加“竖幅 / 横幅 / 比例”等方向要求，除非用户明确要求。',
  '6. 如果原文很短，可以把它写通顺，但要简洁，尽量不超过 200 字，绝对不要加入用户没提的主体或变化。',
  '只输出最终提示词本身，不要解释，不要添加标题、引号或 Markdown。'
].join('\n');

/** Clean up the model's answer: trim fences and a pair of wrapping quotes. */
function cleanRefinedText(value) {
  let text = String(value == null ? '' : value).trim();
  text = text.replace(/^```(?:text|markdown)?\s*/i, '').replace(/\s*```$/i, '').trim();
  if (text.length >= 2 && ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith('“') && text.endsWith('”')))) {
    text = text.slice(1, -1).trim();
  }
  return text;
}

module.exports = {
  UserError, friendlyError, sanitizeText, isImageMime, extractDetail, statusOf,
  REFINE_SYSTEM, cleanRefinedText, toSourceList
};
