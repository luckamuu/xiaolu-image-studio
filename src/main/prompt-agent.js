'use strict';

/**
 * Prompt-polish agent.
 *
 * The renderer never talks to the text model directly. Main orchestrates a
 * small, bounded agent loop:
 *   plan (extract a locked spec + optional questions)
 *     -> draft -> check -> revise (up to two times) -> deliver
 *
 * Every stage is a normal provider refine call with an internal mode prompt.
 * The agent is deliberately constrained to text only; the only "tools" it has
 * are the stages below and the user's answers.
 */

const { UserError } = require('./providers/common');
const { normalizePromptMode, normalizeInstruction, normalizeAgentPromptText, AGENT_PROMPT_IDS } = require('./prompt-modes');

const MAX_REVISIONS = 2;
const MAX_ANSWERS_CHARS = 1200;
const MAX_FOLLOW_UP_CHARS = 800;

const MODE_GOALS = {
  polish: '保真润色：只把原文写得更清楚；只改表达，不添加原文没有的画面细节，不改变任何事实与限制。',
  enrich: '细节扩写：在原文留白处补充不冲突的可见细节，同时完整保留原文明确写出的全部设定与限制。',
  concise: '精简提纯：只删除重复、空话与空洞质量词；完整保留事实、数量、颜色、方位、风格、光线、否定与限制条件。',
  english: '英文提示词：翻译成自然准确的英文提示词；不增删内容，保留专有名词、数字、颜色、方位、否定与参考图指代。',
  custom: '按我的要求：优先遵循用户补充的优化要求；未提到的部分保留原意与限制，不添加要求之外的新画面元素。'
};

function clip(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanBlock(value, max) {
  return String(value == null ? '' : value).replace(/\r\n/g, '\n').trim().slice(0, max);
}

function cleanList(value, { maxItems = 10, maxChars = 220 } = {}) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const item of value) {
    const text = clip(item, maxChars);
    if (text) out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}

function stripCodeFence(text) {
  let value = String(text == null ? '' : text).trim();
  value = value.replace(/^```(?:json|JSON|text|markdown)?\s*/i, '').replace(/\s*```$/, '').trim();
  return value;
}

/** Extract and parse the first JSON object in model text, tolerating fences. */
function parseJsonObject(text) {
  const cleaned = stripCodeFence(text);
  const candidates = [cleaned];
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) candidates.push(cleaned.slice(start, end + 1));
  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate);
      if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    } catch { /* try next candidate */ }
  }
  return null;
}

function normalizeSpec(value) {
  const obj = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    summary: clip(obj.summary, 300),
    mustKeep: cleanList(obj.mustKeep, { maxItems: 10, maxChars: 200 }),
    constraints: cleanList(obj.constraints, { maxItems: 10, maxChars: 200 })
  };
}

function hasSpecShape(value) {
  return !!(value && typeof value === 'object' && !Array.isArray(value) && Array.isArray(value.mustKeep) && Array.isArray(value.constraints));
}

function normalizeQuestions(value) {
  return cleanList(value, { maxItems: 2, maxChars: 240 });
}

function normalizeCheck(value) {
  const passedRaw = value && value.passed;
  const passed = passedRaw === true || passedRaw === 'true';
  let issues = cleanList(value && value.issues, { maxItems: 5, maxChars: 280 });
  if (passed) issues = [];
  else if (!issues.length) issues = ['核对没有通过，请严格按原文改写。'];
  return {
    passed,
    issues,
    summary: clip(value && value.summary, 300)
  };
}

function goalText(mode, instruction) {
  const base = MODE_GOALS[mode] || MODE_GOALS.polish;
  if (mode === 'custom' && instruction) return `${base}\n用户补充的优化要求：${instruction}`;
  return base;
}

function formatSpec(spec) {
  const lines = [];
  if (!spec) return '（尚未提取保真清单，请严格以原文为准）';
  if (!spec.mustKeep.length && !spec.constraints.length) {
    return '（未提取到单独条目；请严格以原文为准）';
  }
  if (spec.mustKeep.length) {
    lines.push('必须保留（mustKeep）：');
    for (const item of spec.mustKeep) lines.push(`- ${item}`);
  }
  if (spec.constraints.length) {
    lines.push('限制条件（constraints）：');
    for (const item of spec.constraints) lines.push(`- ${item}`);
  }
  return lines.join('\n');
}

function buildPlanInput({ original, goal, instruction, answers, referenceCount, skipQuestions }) {
  const parts = ['【原始提示词（这是用户用来生图的描述）】', original, '', '【优化目标】', goal];
  if (instruction) parts.push('', '【用户补充的优化要求】', instruction);
  parts.push('', '【参考图】', referenceCount > 0
    ? `已附带 ${referenceCount} 张参考图，按参考图一、参考图二…的顺序提供。仅用它们理解原文写到的对象，不要把图里原文没写的细节写进清单。`
    : '无');
  if (answers) parts.push('', '【用户对上一轮问题的回答】', answers);
  if (skipQuestions) parts.push('', '【说明】用户选择不再追问，请不要提问，直接依据现有原文与已给出的信息继续。');
  return parts.join('\n');
}

function buildDraftInput({ original, goal, instruction, spec, answers, skipQuestions, referenceCount }) {
  const parts = [
    '【原始提示词（这是用户用来生图的描述）】', original, '',
    '【优化目标】', goal, '',
    '【保真清单】', formatSpec(spec)
  ];
  if (instruction) parts.push('', '【用户补充的优化要求】', instruction);
  if (answers) parts.push('', '【用户对 Agent 问题的回答（属于有效补充，必须遵守）】', answers);
  if (skipQuestions && !answers) parts.push('', '【说明】用户选择跳过追问。按现有原文改写，不要猜测未给出的信息。');
  if (referenceCount > 0) parts.push('', `【参考图】已附带 ${referenceCount} 张，按参考图一、参考图二…顺序；只用它们理解原文写到的对象，不要把图里原文没写的细节写进提示词。`);
  parts.push('', '现在请按以上信息输出最终提示词。');
  return parts.join('\n');
}

function buildFollowupInput({ original, goal, instruction, spec, previousResult, followUp, answers, referenceCount }) {
  const parts = [
    '【原始提示词（这是用户用来生图的描述）】', original, '',
    '【优化目标】', goal
  ];
  if (instruction) parts.push('', '【用户补充的优化要求】', instruction);
  parts.push('', '【保真清单】', formatSpec(spec));
  if (answers) parts.push('', '【用户对 Agent 问题的回答】', answers);
  if (referenceCount > 0) parts.push('', `【参考图】已附带 ${referenceCount} 张，按参考图一、参考图二…顺序。`);
  parts.push('', '【上一版提示词】', previousResult, '', '【用户这次的修改要求】', followUp, '', '只按这次修改要求改动上一版，输出新的最终提示词。');
  return parts.join('\n');
}

function buildReviseInput({ original, goal, instruction, spec, answers, skipQuestions, previousResult, followUp, draft, issues, referenceCount }) {
  const parts = [
    '【原始提示词（这是用户用来生图的描述）】', original, '',
    '【优化目标】', goal, '',
    '【保真清单】', formatSpec(spec)
  ];
  if (instruction) parts.push('', '【用户补充的优化要求】', instruction);
  if (answers) parts.push('', '【用户对 Agent 问题的回答（允许的补充）】', answers);
  if (skipQuestions && !answers) parts.push('', '【说明】用户选择跳过追问。');
  if (referenceCount > 0) parts.push('', `【参考图】已附带 ${referenceCount} 张，按参考图一、参考图二…顺序。`);
  parts.push('', '【上一版提示词】', previousResult || draft, '');
  if (followUp) parts.push('【用户这次的修改要求（允许的改动范围）】', followUp, '');
  parts.push('【待修订的候选提示词】', draft, '', '【核对发现的问题】');
  for (const issue of issues) parts.push(`- ${issue}`);
  parts.push('', '请只修正以上问题，输出修订后的最终提示词。');
  return parts.join('\n');
}

function buildCheckInput({ original, goal, instruction, spec, answers, skipQuestions, previousResult, followUp, draft, referenceCount }) {
  const parts = [
    '【原始提示词（这是用户用来生图的描述）】', original, '',
    '【优化目标】', goal, '',
    '【保真清单】', formatSpec(spec)
  ];
  if (instruction) parts.push('', '【用户补充的优化要求】', instruction);
  if (answers) parts.push('', '【用户对 Agent 问题的回答（属于明确允许的补充）】', answers);
  if (skipQuestions && !answers) parts.push('', '【说明】用户选择跳过追问，按现有原文核对即可。');
  if (referenceCount > 0) parts.push('', `【参考图】已附带 ${referenceCount} 张，按参考图一、参考图二…顺序。`);
  if (followUp) parts.push('', '【用户后续修改要求（属于明确允许的改动范围）】', followUp, '', '【修改前的上一版提示词（仅用于理解后续修改）】', previousResult || '');
  parts.push('', '【候选提示词】', draft, '', '请按规则逐项核对候选提示词。');
  return parts.join('\n');
}

const AGENT_STAGE_TITLES = {
  'agent-plan': '理解与提取（只输出 JSON）',
  'agent-draft': '起草提示词（只输出最终提示词）',
  'agent-check': '保真核对（只输出 JSON）',
  'agent-revise': '自动修订（只输出最终提示词）',
  'agent-followup': '后续修改（只输出最终提示词）',
  'agent-upgrade': '升级基准提示词（只输出 JSON）'
};

/** User message for the "升级提示词" button. */
function buildUpgradeInput(stage, promptText) {
  return [
    '【阶段】', `${stage} · ${AGENT_STAGE_TITLES[stage] || stage}`, '',
    '【当前基准提示词】', promptText, '',
    '请判断这份基准提示词是否合理，再只输出包含 assessment / problems / upgraded 的合法 JSON 对象。'
  ].join('\n');
}

/** Parse and validate the JSON returned by the prompt-upgrade stage. */
function normalizeUpgradeResult(text) {
  const parsed = parseJsonObject(text);
  if (!parsed || typeof parsed.upgraded !== 'string' || !parsed.upgraded.trim()) {
    throw new UserError('模型返回的升级结果不完整，请重试。');
  }
  const upgraded = normalizeAgentPromptText(parsed.upgraded);
  return {
    upgraded,
    assessment: clip(parsed.assessment, 600),
    problems: cleanList(parsed.problems, { maxItems: 6, maxChars: 300 })
  };
}

/**
 * Run one bounded agent turn.
 *
 * @param {object} payload
 * @param {object} deps
 * @param {(input:{stage:string,prompt:string,onDelta:Function,onReasoning:Function})=>Promise<string>} deps.runStage
 * @param {(event:object)=>void} deps.onEvent
 * @param {AbortSignal} [deps.signal]
 */
async function runPromptAgent(payload, deps = {}) {
  if (!payload || typeof payload !== 'object') throw new UserError('润色请求不完整。');
  const runStage = deps.runStage;
  if (typeof runStage !== 'function') throw new Error('runStage is required');
  const onEvent = typeof deps.onEvent === 'function' ? deps.onEvent : () => {};
  const signal = deps.signal || null;

  const original = cleanBlock(payload.prompt, 4000);
  if (!original.trim()) throw new UserError('请先写下画面或修改想法，再使用润色。');
  const mode = normalizePromptMode(payload.mode);
  const instruction = normalizeInstruction(payload.instruction || '');
  if (mode === 'custom' && !instruction) {
    throw new UserError('请先填写你的优化要求，例如“更有电影感，保留人物不变”。');
  }
  const answers = cleanBlock(payload.answers, MAX_ANSWERS_CHARS);
  const followUp = cleanBlock(payload.followUp, MAX_FOLLOW_UP_CHARS);
  const previousResult = cleanBlock(payload.previousResult, 4000);
  const referenceCount = Math.max(0, Math.min(8, Number(payload.referenceCount) || 0));
  const skipQuestions = payload.skipQuestions === true;
  const allowFollowUp = !!(followUp && previousResult);
  const goal = goalText(mode, instruction);

  let spec = hasSpecShape(payload.spec) ? normalizeSpec(payload.spec) : null;
  let passed = false;
  let revisions = 0;
  let checkRounds = 0;
  let lastIssues = [];
  let lastSummary = '';
  let draft = '';

  const emit = event => {
    try { onEvent(event); } catch { /* progress is best-effort */ }
  };
  const aborted = () => {
    if (signal && signal.aborted) {
      const error = new Error('Aborted');
      error.name = 'AbortError';
      throw error;
    }
  };

  async function streamStage(stageMode, prompt, displayStage, { forwardDeltas = false } = {}) {
    aborted();
    emit({ type: 'stage', stage: displayStage, status: 'running' });
    let assembled = '';
    let thinkingSent = false;
    let text;
    try {
      text = await runStage({
        stage: stageMode,
        prompt,
        onDelta: delta => {
          if (!delta) return;
          assembled += delta;
          if (forwardDeltas) {
            emit({ type: 'delta', stage: displayStage, delta });
          }
        },
        onReasoning: delta => {
          if (!delta || thinkingSent) return;
          thinkingSent = true;
          emit({ type: 'thinking', stage: displayStage });
        }
      });
    } catch (error) {
      emit({ type: 'stage', stage: displayStage, status: 'error' });
      throw error;
    }
    aborted();
    const finalText = String(text == null ? assembled : text).trim();
    if (forwardDeltas) {
      emit({ type: 'stage', stage: displayStage, status: 'done', text: finalText });
    }
    return finalText;
  }

  // 1) Understand the description and extract a locked spec. If the caller
  //    already supplied a reviewed spec (answers/retry/follow-up), skip this.
  const resumeWithSpec = !!spec;
  if (!resumeWithSpec) {
    const planRaw = await streamStage('agent-plan', buildPlanInput({
      original, goal, instruction, answers, referenceCount, skipQuestions
    }), 'plan');
    const plan = parseJsonObject(planRaw);
    if (!plan) throw new UserError('Agent 的保真清单格式异常，请重试。');
    spec = normalizeSpec(plan);
    const questions = skipQuestions || answers ? [] : normalizeQuestions(plan.questions);
    emit({ type: 'plan', spec, questions });
    emit({ type: 'stage', stage: 'plan', status: 'done' });
    if (questions.length) {
      return {
        status: 'awaiting_answers',
        spec,
        questions,
        result: '',
        passed: false,
        issues: [],
        revisions: 0,
        checkRounds: 0
      };
    }
  }

  if (!spec) spec = normalizeSpec({});

  // 2) Draft. A follow-up modifies the previously approved result instead of
  //    drafting from scratch.
  aborted();
  if (allowFollowUp) {
    draft = await streamStage('agent-followup', buildFollowupInput({
      original, goal, instruction, spec, previousResult, followUp, answers, referenceCount
    }), 'draft', { forwardDeltas: true });
  } else {
    draft = await streamStage('agent-draft', buildDraftInput({
      original, goal, instruction, spec, answers, skipQuestions, referenceCount
    }), 'draft', { forwardDeltas: true });
  }
  if (!draft) throw new UserError('Agent 没有返回可用的提示词，请重试。');

  // 3) Check, and automatically revise when the verifier finds real problems.
  for (let round = 1; round <= MAX_REVISIONS + 1; round += 1) {
    aborted();
    const checkRaw = await streamStage('agent-check', buildCheckInput({
      original, goal, instruction, spec, answers, skipQuestions, previousResult, followUp, draft, referenceCount
    }), 'check');
    const parsedCheck = parseJsonObject(checkRaw);
    if (!parsedCheck) throw new UserError('Agent 的核对结果格式异常，请重试。');
    const check = normalizeCheck(parsedCheck);
    checkRounds = round;
    lastIssues = check.issues;
    lastSummary = check.summary;
    passed = check.passed;
    emit({
      type: 'check', passed: check.passed, issues: check.issues,
      summary: check.summary, round
    });
    emit({ type: 'stage', stage: 'check', status: check.passed ? 'done' : 'warning' });
    if (check.passed) break;
    if (round > MAX_REVISIONS) break;

    revisions += 1;
    emit({ type: 'stage', stage: 'revise', status: 'running', round });
    const revised = await streamStage('agent-revise', buildReviseInput({
      original, goal, instruction, spec, answers, skipQuestions, previousResult, followUp,
      draft, issues: check.issues, referenceCount
    }), 'revise', { forwardDeltas: true });
    if (!revised) throw new UserError('Agent 修订后没有返回可用的提示词，请重试。');
    draft = revised;
  }

  emit({ type: 'stage', stage: 'deliver', status: passed ? 'done' : 'warning' });
  return {
    status: 'done',
    result: draft,
    spec,
    passed,
    issues: lastIssues,
    summary: lastSummary,
    revisions,
    checkRounds
  };
}

module.exports = {
  runPromptAgent,
  parseJsonObject,
  normalizeSpec,
  normalizeQuestions,
  normalizeCheck,
  formatSpec,
  buildPlanInput,
  buildDraftInput,
  buildFollowupInput,
  buildReviseInput,
  buildCheckInput,
  buildUpgradeInput,
  normalizeUpgradeResult,
  AGENT_STAGE_TITLES,
  AGENT_PROMPT_IDS,
  MAX_REVISIONS
};
