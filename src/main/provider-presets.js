'use strict';

/**
 * Built-in provider presets for the two-slot model settings dialog.
 *
 * Mainstream chat clients (Cherry Studio, Chatbox, Open WebUI) present known
 * providers with their official endpoint pre-filled, and keep "custom
 * provider / proxy" as a separate user-added option. We mirror that here:
 * known providers are fixed to their official Base URL, while the proxy preset
 * is the only one whose name, Base URL and protocol are free-form.
 */
const { normalizeModel } = require('./capabilities');

const PROVIDER_PRESETS = [
  {
    id: 'openai',
    label: 'OpenAI',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    roles: ['image', 'prompt'],
    recommended: true,
    models: {
      image: [
        'gpt-image-2.6-sunburst',
        'gpt-image-2.6-flare',
        'gpt-image-2.5-sunburst',
        'gpt-image-2',
        'gpt-image-1.5',
        'gpt-image-1',
        'dall-e-3'
      ],
      prompt: ['gpt-6.3-astra', 'gpt-5.4-mini', 'gpt-5.4', 'gpt-4.1-mini', 'gpt-4o-mini']
    }
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    roles: ['image', 'prompt'],
    models: {
      image: [
        'gemini-3-pro-image',
        'gemini-3.1-flash-image',
        'gemini-nano-banana-3',
        'gemini-2.5-flash-image'
      ],
      prompt: ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.5-pro']
    }
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    roles: ['prompt'],
    models: {
      prompt: ['claude-sonnet-latest', 'claude-opus-latest', 'claude-haiku-latest']
    }
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com',
    roles: ['prompt'],
    models: {
      prompt: ['deepseek-chat', 'deepseek-reasoner']
    }
  },
  {
    id: 'proxy',
    label: '自定义代理',
    protocol: 'openai',
    baseUrl: '',
    roles: ['image', 'prompt'],
    custom: true,
    models: { image: [], prompt: [] }
  }
];

function normalizePresetModels(preset, role) {
  const ids = preset && preset.models && Array.isArray(preset.models[role]) ? preset.models[role] : [];
  return ids.map(id => normalizeModel(preset.protocol, { id, source: 'preset' }, { role }))
    .filter(model => model.kind === (role === 'image' ? 'image' : 'text'));
}

/** Renderer-facing preset list: protocol, official Base URL and normalized models per role. */
function getProviderPresets() {
  return PROVIDER_PRESETS.map(preset => ({
    id: preset.id,
    label: preset.label,
    protocol: preset.protocol,
    baseUrl: preset.baseUrl,
    roles: preset.roles.slice(),
    custom: preset.custom === true,
    recommended: preset.recommended === true,
    models: {
      image: preset.roles.includes('image') ? normalizePresetModels(preset, 'image') : [],
      prompt: preset.roles.includes('prompt') ? normalizePresetModels(preset, 'prompt') : []
    }
  }));
}

function getProviderPreset(id) {
  return getProviderPresets().find(preset => preset.id === id) || null;
}

module.exports = { PROVIDER_PRESETS, getProviderPresets, getProviderPreset };
