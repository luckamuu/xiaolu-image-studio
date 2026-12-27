'use strict';

/**
 * Thinking-level helpers for the prompt model.
 *
 * The prompt agent runs on text models from three protocol families. Each
 * family exposes reasoning depth differently; these helpers map the single UI
 * choice onto their native request fields. "auto" means "send no extra field,
 * leave the decision to the model" so existing calls keep working unchanged.
 */

const THINKING_LEVELS = ['auto', 'low', 'medium', 'high', 'xhigh', 'max'];
const GEMINI_BUDGETS = { low: 1024, medium: 4096, high: 8192, xhigh: 12288, max: 16384 };

function normalizeThinkingLevel(value) {
  const level = String(value == null ? '' : value).trim().toLowerCase();
  return THINKING_LEVELS.includes(level) ? level : 'auto';
}

/** OpenAI Chat Completions / DeepSeek: `reasoning_effort`. */
function openAIReasoningEffort(level) {
  const normalized = normalizeThinkingLevel(level);
  return normalized === 'auto' ? null : normalized;
}

/**
 * Gemini accepts `thinkingLevel` on the newer models (Gemini 3+) and
 * `thinkingBudget` on the 2.5 family. Use the model name only to choose the
 * field; the value still comes from the single selected level.
 */
function geminiThinkingConfig(modelId, level) {
  const normalized = normalizeThinkingLevel(level);
  if (normalized === 'auto') return null;
  const model = String(modelId || '').toLowerCase();
  if (/gemini-(?:[3-9]|[1-9]\d)/.test(model)) {
    return { thinkingLevel: normalized === 'max' ? 'xhigh' : normalized };
  }
  return { thinkingBudget: GEMINI_BUDGETS[normalized] };
}

/** Anthropic Messages: `output_config.effort` (low / medium / high / max). */
function anthropicOutputConfig(level) {
  const normalized = normalizeThinkingLevel(level);
  return normalized === 'auto' ? null : { effort: normalized };
}

module.exports = {
  THINKING_LEVELS,
  normalizeThinkingLevel,
  openAIReasoningEffort,
  geminiThinkingConfig,
  anthropicOutputConfig
};
