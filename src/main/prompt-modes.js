'use strict';

/**
 * Prompt optimization modes.
 *
 * These live in the main process because they decide what is sent to the text
 * model. The renderer only chooses a mode id; it never supplies arbitrary
 * system instructions (the "custom" mode is wrapped inside a fixed template).
 */

const { UserError } = require('./providers/common');

const MAX_INSTRUCTION_CHARS = 200;

const PROMPT_MODE_CONFIG = {
  polish: { temperature: 0.3, maxTokens: 1200 },
  enrich: { temperature: 0.65, maxTokens: 1600 },
  concise: { temperature: 0.2, maxTokens: 800 },
  english: { temperature: 0.35, maxTokens: 1400 },
  custom: { temperature: 0.5, maxTokens: 1400 }
};
const PROMPT_MODE_IDS = Object.keys(PROMPT_MODE_CONFIG);

const ONLY_OUTPUT = '只输出最终提示词本身：不要解释、标题、编号、引号、代码块或 Markdown 前后缀。';

function modePrompt(body) {
  return [body.trim(), '', ONLY_OUTPUT].join('\n');
}

const MODE_PROMPTS = {
  polish: modePrompt(`你是「小鹿绘境」的提示词润色助手。你的任务是让用户的提示词更清楚、更容易被图像模型执行，而不是替用户重新设计画面。

优化规则：
1. 保留原意：完整保留用户的主体、动作、场景、光线、风格，以及所有“保持 / 不要改 / 只修改 / 参考图一 / 参考图二”等要求。润色只改措辞、语序与结构，不要自行添加、删减或改写实质内容。
2. 局部修改要克制：如果用户是在编辑已有图片（例如“去掉某个物体”），只把要修改的地方和“其余保持不变”说清楚；不要顺带改变构图、姿态、五官、服装、配色、氛围或画幅方向。
3. 参考图只用来理解主体和修改对象，不要凭空猜测或把画面转写成冗长描述；看不清的细节不要写。
4. 只有用户明确要求“丰富 / 展开 / 更有创意”时，才可以补充原意范围内的细节；否则不要自行添加“电影感、雾气、特定光线、竖幅”等用户没提出的设定。
5. 画面比例、分辨率、张数、种子等由应用参数控制，不要写进提示词，除非用户明确要求。
6. 如果原文很短，可以把它写通顺，但要简洁，尽量不超过 200 字，绝对不要加入用户没提的主体或变化。
7. 使用与用户原文相同的语言输出。`),

  enrich: modePrompt(`你是「小鹿绘境」的提示词扩写专家。把用户的简短想法扩写成画面感强、可直接用于图像生成模型的详细提示词。

优化规则：
1. 保留原始意图与核心主体：不改变用户指定的人物身份、动作、地点、风格或修改目标；不新增与原文矛盾的主体、文字、标志或道具。
2. 在原文的留白处补充具体、可见的细节：主体的外观、材质、姿态与表情；前景和背景；时间、天气与氛围；光线方向与色调；构图与镜头视角；艺术风格、媒介与质感（如摄影、插画、水彩、3D 渲染）。
3. 可以做合理的画面想象，但不要编造参考图里看不清的具体细节；如果附带了参考图，只补充与用户意图一致的内容。用户写了“保持不变 / 不要改”的部分，绝不改写。
4. 不要写画面比例、分辨率、张数、种子或 --ar 等生成参数，它们由应用界面控制；除非用户原文明确要求。
5. 使用与用户原文相同的语言输出（除非用户明确要求其他语言）。中文约 80–220 字，英文约 60–160 词；信息密度优先，避免同义词堆砌和“杰作、8K、超精细”之类空洞的套话。
6. 不要输出多个方案、标题或解释。`),

  concise: modePrompt(`你是提示词精简编辑。把用户的提示词压缩成更短、更直接、信息密度更高的版本，方便图像模型执行。

优化规则：
1. 必须保留：主体、关键动作、场景、风格、光线、重要限制，以及所有“保持不变 / 不要改 / 只修改”的约束和“参考图一 / 参考图二”等指代。
2. 删除：重复表述、前后矛盾、空洞的修饰词和质量套话（如“高质量、杰作、8K、超精细”），除非这些是用户明确要求的风格或画面内容。
3. 不要新增用户没有提到的内容，不要改变原意。
4. 使用与用户原文相同的语言输出；用简短的短语和清晰的语序承载关键信息，不要丢掉修饰关系。
5. 目标长度约为原文的 40%–70%，但不要为了短而丢失关键约束。`),

  english: modePrompt(`你是专业的中英双语提示词翻译与优化专家。把用户的提示词改写为自然、准确、适合英文图像生成模型的英文提示词。

优化规则：
1. 完整保留原意：主体、动作、场景、风格、光线、限制条件，以及“保持不变 / 不要改 / 只修改”等要求；把“参考图一 / 参考图二”等指代写成 “reference image 1 / reference image 2”。
2. 不要新增或删减实质内容。原文是中文时，按英文生图习惯调整语序与用词，不要逐字直译；原文已经是英文时，按同样原则润色。
3. 使用具体、可画出的英文描述，保留用户指定的专有名词、品牌名和画面中需要出现的文字原文。
4. 不要写画面比例、分辨率、张数、种子或 --ar 等生成参数，它们由应用界面控制；除非用户原文明确要求。
5. 只输出英文提示词，不要输出翻译说明或中文注释。`),

  custom: instruction => modePrompt(`你是「小鹿绘境」的提示词优化助手。请按照用户给出的「优化要求」改写提示词。

优化规则：
1. 严格遵循下面的「优化要求」；没有涉及的部分，保留原意、主体、场景、风格、限制条件以及“参考图一 / 参考图二”等指代，不要擅自改动。
2. 不编造参考图中看不清的细节；不添加画面比例、分辨率、张数、种子等生成参数，除非优化要求明确要求。
3. 使用与用户原文相同的语言输出，除非优化要求中明确要求翻译成其他语言。
4. 不要输出解释或说明。

用户优化要求：${instruction}`)
};

function normalizePromptMode(mode) {
  const value = String(mode == null ? '' : mode).trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PROMPT_MODE_CONFIG, value) ? value : 'polish';
}

function normalizeInstruction(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, MAX_INSTRUCTION_CHARS);
}

/**
 * Validate a request and return everything the providers need. Throws a
 * UserError (already user-facing Chinese) when the mode/instruction is invalid.
 */
function resolveRefineMode(mode, instruction) {
  const id = normalizePromptMode(mode);
  const note = normalizeInstruction(instruction);
  if (id === 'custom' && !note) {
    throw new UserError('请先填写你的优化要求，例如“更有电影感，保留人物不变”。');
  }
  const config = PROMPT_MODE_CONFIG[id];
  const builder = MODE_PROMPTS[id];
  const systemPrompt = typeof builder === 'function' ? builder(note) : builder;
  return {
    id,
    instruction: note,
    systemPrompt,
    temperature: config.temperature,
    maxTokens: config.maxTokens
  };
}

module.exports = {
  PROMPT_MODE_IDS,
  MAX_INSTRUCTION_CHARS,
  normalizePromptMode,
  normalizeInstruction,
  resolveRefineMode
};
