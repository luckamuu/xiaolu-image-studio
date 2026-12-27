import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PROVIDER_PRESETS, getProviderPresets, getProviderPreset } = require('../src/main/provider-presets.js');

test('provider presets: official providers + one custom proxy, with expected endpoints and roles', () => {
  const presets = getProviderPresets();
  assert.deepEqual(presets.map(preset => preset.id), ['openai', 'gemini', 'anthropic', 'deepseek', 'proxy']);
  const byId = Object.fromEntries(presets.map(preset => [preset.id, preset]));
  assert.equal(byId.openai.baseUrl, 'https://api.openai.com/v1');
  assert.equal(byId.openai.protocol, 'openai');
  assert.deepEqual(byId.openai.roles, ['image', 'prompt']);
  assert.equal(byId.gemini.baseUrl, 'https://generativelanguage.googleapis.com');
  assert.equal(byId.gemini.protocol, 'gemini');
  assert.equal(byId.anthropic.protocol, 'anthropic');
  assert.deepEqual(byId.anthropic.roles, ['prompt']);
  assert.equal(byId.deepseek.protocol, 'openai');
  assert.equal(byId.deepseek.baseUrl, 'https://api.deepseek.com');
  assert.deepEqual(byId.deepseek.roles, ['prompt']);
  for (const id of ['openai', 'gemini', 'anthropic', 'deepseek']) {
    assert.equal(byId[id].custom, false);
    assert.ok(byId[id].baseUrl.startsWith('https://'));
  }
  assert.equal(byId.proxy.custom, true);
  assert.deepEqual(byId.proxy.roles, ['image', 'prompt']);
  assert.equal(byId.proxy.baseUrl, '');
  assert.deepEqual(byId.proxy.models, { image: [], prompt: [] });
  assert.equal(getProviderPreset('proxy').custom, true);
  assert.equal(getProviderPreset('missing'), null);
  assert.equal(PROVIDER_PRESETS.length, 5);
});

test('provider presets: curated models are normalized with the right kind for their role', () => {
  for (const preset of getProviderPresets()) {
    for (const role of ['image', 'prompt']) {
      const models = preset.models[role];
      if (!preset.roles.includes(role)) assert.equal(models.length, 0);
      for (const model of models) {
        assert.equal(model.kind, role === 'image' ? 'image' : 'text', `${preset.id}/${role}/${model.id}`);
        assert.equal(model.id, String(model.id).trim());
        assert.equal(typeof model.name, 'string');
        assert.ok(Array.isArray(model.caps) && model.caps.length > 0);
        assert.ok(model.capabilities && typeof model.capabilities === 'object');
      }
      const ids = models.map(model => model.id);
      assert.equal(new Set(ids).size, ids.length, 'duplicate model IDs in ' + preset.id + '/' + role);
    }
  }
  const byId = Object.fromEntries(getProviderPresets().map(preset => [preset.id, preset]));
  assert.ok(byId.openai.models.image.length >= 5);
  assert.ok(byId.openai.models.image.some(model => model.id === 'gpt-image-2.6-sunburst'));
  assert.ok(byId.openai.models.prompt.some(model => model.id === 'gpt-5.4-mini'));
  assert.ok(byId.openai.models.prompt.some(model => model.id === 'gpt-6.3-astra'));
  assert.ok(byId.gemini.models.image.some(model => model.id === 'gemini-3-pro-image'));
  assert.ok(byId.gemini.models.prompt.some(model => model.id === 'gemini-3.8-flash'));
  assert.ok(byId.anthropic.models.prompt.some(model => model.id === 'claude-sonnet-latest'));
  assert.ok(byId.deepseek.models.prompt.some(model => model.id === 'deepseek-reasoner'));
  assert.deepEqual(byId.openai.models.image.map(model => model.kind).every(kind => kind === 'image'), true);
  assert.deepEqual(byId.deepseek.models.prompt.map(model => model.kind).every(kind => kind === 'text'), true);
});

test('provider presets: every role has a sensible default preset and default model', () => {
  for (const role of ['image', 'prompt']) {
    const candidates = getProviderPresets().filter(preset => preset.roles.includes(role));
    assert.ok(candidates.length >= 2, 'expected presets for ' + role);
    assert.ok(candidates.some(preset => preset.id === (role === 'image' ? 'gemini' : 'deepseek')));
  }
  const openaiImage = getProviderPreset('openai').models.image;
  assert.equal(openaiImage.find(model => model.recommended).id, 'gpt-image-2.6-sunburst');
  const geminiImage = getProviderPreset('gemini').models.image;
  assert.equal(geminiImage.find(model => model.recommended).id, 'gemini-3-pro-image');
  const anthropicPrompt = getProviderPreset('anthropic').models.prompt;
  assert.equal(anthropicPrompt.find(model => model.recommended).id, 'claude-sonnet-latest');
});
