'use strict';

const openai = require('./openai');
const gemini = require('./gemini');
const anthropic = require('./anthropic');
const { normalizeLoadedModels } = require('../capabilities');
const { UserError } = require('./common');

const adapters = { openai, gemini, anthropic };

function getAdapter(protocol) {
  const adapter = adapters[protocol];
  if (!adapter) throw new UserError('不支持的接口协议');
  return adapter;
}

async function listModels(protocol, profile, apiKey, role) {
  const adapter = getAdapter(protocol);
  const raw = await adapter.listModels(profile, apiKey);
  return {
    rawCount: raw.length,
    models: normalizeLoadedModels(protocol, raw, role)
  };
}

async function generateImage({ protocol, ...args }) {
  const adapter = getAdapter(protocol);
  if (protocol === 'anthropic') throw new UserError('Anthropic Claude 官方接口只输出文本，不能生成图片。请在「模型设置」中为图片模型选择支持生图的接口。');
  if (typeof adapter.generateImage !== 'function') throw new UserError('当前协议不支持图片生成');
  return adapter.generateImage(args);
}

async function refinePrompt({ protocol, ...args }) {
  const adapter = getAdapter(protocol);
  if (typeof adapter.refinePrompt !== 'function') throw new UserError('当前协议不支持提示词润色');
  return adapter.refinePrompt(args);
}

module.exports = { listModels, generateImage, refinePrompt, adapters };
