'use strict';

const { contextBridge, ipcRenderer } = require('electron');

async function invoke(channel, ...args) {
  const result = await ipcRenderer.invoke(channel, ...args);
  if (!result || typeof result !== 'object') throw new Error('应用没有返回有效结果，请重试。');
  if (!result.ok) throw new Error((result.error && result.error.message) || '操作失败，请稍后重试。');
  return result.data;
}

const progressListeners = new Set();
ipcRenderer.on('generation:progress', (_event, payload) => {
  for (const listener of Array.from(progressListeners)) {
    try { listener(payload); } catch { /* a listener error must not break others */ }
  }
});

contextBridge.exposeInMainWorld('huijing', {
  getState: () => invoke('app:getState'),
  testConnection: draft => invoke('profiles:testConnection', draft),
  saveProfile: draft => invoke('profiles:save', draft),
  saveModelSettings: payload => invoke('settings:saveSlots', payload),
  selectImageModel: modelId => invoke('settings:selectImageModel', modelId),
  describeManualModel: payload => invoke('models:describeManual', payload),
  pickImage: () => invoke('library:pickImage'),
  pickImages: () => invoke('library:pickImages'),
  exportImage: recordId => invoke('library:exportImage', { recordId }),
  openDataFolder: () => invoke('library:openDataFolder'),
  createGroup: name => invoke('library:createGroup', { name }),
  renameGroup: (id, name) => invoke('library:renameGroup', { id, name }),
  moveRecords: (recordIds, groupId) => invoke('library:moveRecords', { recordIds, groupId }),
  deleteRecords: recordIds => invoke('library:deleteRecords', { recordIds }),
  deleteGroup: (id, deleteRecords = false) => invoke('library:deleteGroup', { id, deleteRecords }),
  generate: payload => invoke('library:generate', payload),
  refinePrompt: payload => invoke('prompt:refine', payload),
  onProgress: callback => {
    if (typeof callback !== 'function') return () => {};
    progressListeners.add(callback);
    return () => progressListeners.delete(callback);
  },
  assetUrl: file => 'hj-media://asset/' + encodeURIComponent(String(file || ''))
});
