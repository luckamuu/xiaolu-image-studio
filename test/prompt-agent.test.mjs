import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const agent = require('../src/main/prompt-agent.js');

const SPEC = { summary: '一只白猫坐在窗台', mustKeep: ['一只白猫', '窗台'], constraints: ['只改背景'] };
const planJson = (extra = {}) => JSON.stringify({ ...SPEC, questions: [], ...extra });

function collect() {
  const events = [];
  return { events, onEvent: event => events.push(event) };
}

test('prompt-agent: plan asks at most two questions and stops before drafting', async () => {
  const calls = [];
  const { events, onEvent } = collect();
  const result = await agent.runPromptAgent({
    prompt: '把背景改一下，它坐在窗台', mode: 'polish'
  }, {
    onEvent,
    runStage: async ({ stage, prompt }) => {
      calls.push(stage);
      assert.match(prompt, /原始提示词/);
      return JSON.stringify({
        summary: '把背景改一下', mustKeep: ['白猫坐在窗台'], constraints: ['只改背景'],
        questions: ['“它”指哪张参考图里的对象？', '要把背景换成什么？', '第三条不应该出现']
      });
    }
  });
  assert.deepEqual(calls, ['agent-plan']);
  assert.equal(result.status, 'awaiting_answers');
  assert.equal(result.questions.length, 2);
  assert.deepEqual(result.spec.mustKeep, ['白猫坐在窗台']);
  assert.deepEqual(result.spec.constraints, ['只改背景']);
  assert.equal(result.result, '');
  assert.ok(events.some(e => e.type === 'plan' && e.questions.length === 2));
  assert.equal(events.some(e => e.type === 'delta'), false);
});

test('prompt-agent: plan -> draft -> check passes and returns the locked result', async () => {
  const calls = [];
  const { events, onEvent } = collect();
  const result = await agent.runPromptAgent({ prompt: '一只白猫坐在窗台', mode: 'polish' }, {
    onEvent,
    runStage: async ({ stage, onDelta, onReasoning }) => {
      calls.push(stage);
      if (stage === 'agent-plan') return '```json\n' + planJson() + '\n```';
      if (stage === 'agent-draft') {
        onReasoning('想想怎么更清楚');
        onDelta('一只白猫');
        onDelta('坐在窗台。');
        return '一只白猫坐在窗台。';
      }
      if (stage === 'agent-check') return JSON.stringify({ passed: true, issues: [], summary: '通过' });
      throw new Error('unexpected stage: ' + stage);
    }
  });
  assert.deepEqual(calls, ['agent-plan', 'agent-draft', 'agent-check']);
  assert.equal(result.status, 'done');
  assert.equal(result.passed, true);
  assert.equal(result.result, '一只白猫坐在窗台。');
  assert.equal(result.revisions, 0);
  assert.equal(result.checkRounds, 1);
  assert.deepEqual(result.spec.mustKeep, ['一只白猫', '窗台']);
  const stages = events.filter(e => e.type === 'stage').map(e => `${e.stage}:${e.status}`);
  assert.ok(stages.includes('plan:running')); assert.ok(stages.includes('plan:done'));
  assert.ok(stages.includes('draft:running')); assert.ok(stages.includes('draft:done'));
  assert.ok(stages.includes('check:running')); assert.ok(stages.includes('check:done'));
  assert.ok(stages.includes('deliver:done'));
  assert.deepEqual(events.filter(e => e.type === 'delta').map(e => e.delta), ['一只白猫', '坐在窗台。']);
  assert.ok(events.some(e => e.type === 'thinking' && e.stage === 'draft'));
  assert.equal(events.filter(e => e.type === 'check').length, 1);
});

test('prompt-agent: a failed check triggers automatic revision and a second check', async () => {
  const calls = [];
  const { events, onEvent } = collect();
  let drafts = 0;
  const result = await agent.runPromptAgent({ prompt: '一只白猫坐在窗台', mode: 'polish' }, {
    onEvent,
    runStage: async ({ stage, prompt, onDelta }) => {
      calls.push(stage);
      if (stage === 'agent-plan') return planJson();
      if (stage === 'agent-draft') { drafts++; return '一只白猫坐在下雪的窗台。'; }
      if (stage === 'agent-check') {
        if (calls.filter(x => x === 'agent-check').length === 1) {
          return JSON.stringify({ passed: false, issues: ['新增了原文没有的“下雪”'], summary: '发现新增内容' });
        }
        assert.match(prompt, /候选提示词/);
        return JSON.stringify({ passed: true, issues: [], summary: '已修正' });
      }
      if (stage === 'agent-revise') {
        assert.match(prompt, /新增了原文没有的“下雪”/);
        assert.match(prompt, /一只白猫坐在下雪的窗台/);
        onDelta('一只白猫坐在窗台。');
        return '一只白猫坐在窗台。';
      }
      throw new Error('unexpected stage: ' + stage);
    }
  });
  assert.equal(drafts, 1);
  assert.deepEqual(calls, ['agent-plan', 'agent-draft', 'agent-check', 'agent-revise', 'agent-check']);
  assert.equal(result.passed, true);
  assert.equal(result.result, '一只白猫坐在窗台。');
  assert.equal(result.revisions, 1);
  assert.equal(result.checkRounds, 2);
  const checks = events.filter(e => e.type === 'check');
  assert.equal(checks.length, 2);
  assert.equal(checks[0].passed, false);
  assert.deepEqual(checks[0].issues, ['新增了原文没有的“下雪”']);
  assert.equal(checks[1].passed, true);
  assert.ok(events.some(e => e.stage === 'revise' && e.type === 'delta'));
});

test('prompt-agent: follow-up modifies the previous result without re-planning', async () => {
  const calls = [];
  const prompts = [];
  const result = await agent.runPromptAgent({
    prompt: '一只白猫坐在窗台', mode: 'polish',
    spec: SPEC, previousResult: '一只白猫坐在窗台。', followUp: '更强调窗外的暖光', answers: '是一扇木窗'
  }, {
    runStage: async ({ stage, prompt, onDelta }) => {
      calls.push(stage); prompts.push(prompt);
      if (stage === 'agent-followup') {
        assert.match(prompt, /更强调窗外的暖光/);
        assert.match(prompt, /一只白猫坐在窗台。/);
        assert.match(prompt, /是一扇木窗/);
        onDelta('一只白猫坐在木窗台，窗外暖光。');
        return '一只白猫坐在木窗台，窗外暖光。';
      }
      if (stage === 'agent-check') {
        assert.match(prompt, /更强调窗外的暖光/);
        return JSON.stringify({ passed: true, issues: [], summary: 'ok' });
      }
      throw new Error('unexpected stage: ' + stage);
    }
  });
  assert.deepEqual(calls, ['agent-followup', 'agent-check']);
  assert.equal(result.passed, true);
  assert.equal(result.result, '一只白猫坐在木窗台，窗外暖光。');
  assert.equal(result.revisions, 0);
  assert.ok(prompts.some(p => p.includes('属于明确允许的改动范围')));
});

test('prompt-agent: malformed plan/check JSON fails clearly instead of silently accepting drift', async () => {
  await assert.rejects(
    () => agent.runPromptAgent({ prompt: '白猫', mode: 'polish' }, {
      runStage: async () => 'not json at all'
    }),
    /保真清单格式异常/
  );
  await assert.rejects(
    () => agent.runPromptAgent({ prompt: '白猫', mode: 'polish' }, {
      runStage: async ({ stage }) => stage === 'agent-plan' ? planJson() : (stage === 'agent-draft' ? '白猫。' : 'not json')
    }),
    /核对结果格式异常/
  );
  assert.deepEqual(agent.parseJsonObject('```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(agent.parseJsonObject('no object'), null);
  const normalized = agent.normalizeSpec({ mustKeep: [' a ', '', 'b'], constraints: 'bad', summary: ' s ' });
  assert.deepEqual(normalized, { summary: 's', mustKeep: ['a', 'b'], constraints: [] });
  const check = agent.normalizeCheck({ passed: false, issues: [] });
  assert.equal(check.passed, false);
  assert.ok(check.issues.length >= 1);
});

test('prompt-agent: upgrade input and JSON parsing validate the replacement prompt', () => {
  const input = agent.buildUpgradeInput('agent-draft', 'CURRENT BASE PROMPT');
  assert.match(input, /agent-draft/);
  assert.match(input, /CURRENT BASE PROMPT/);
  assert.match(input, /assessment/);
  const parsed = agent.normalizeUpgradeResult('```json\n' + JSON.stringify({
    assessment: '规则更清楚', problems: ['输出格式不够明确'], upgraded: '  NEW BASE PROMPT  '
  }) + '\n```');
  assert.deepEqual(parsed, { upgraded: 'NEW BASE PROMPT', assessment: '规则更清楚', problems: ['输出格式不够明确'] });
  assert.throws(() => agent.normalizeUpgradeResult('not json'), /升级结果不完整/);
  assert.throws(() => agent.normalizeUpgradeResult('{"upgraded":"   "}'), /升级结果不完整/);
});
