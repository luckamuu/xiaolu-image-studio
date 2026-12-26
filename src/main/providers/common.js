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
  cleanRefinedText, toSourceList
};
