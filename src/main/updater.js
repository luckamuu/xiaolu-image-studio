'use strict';

/**
 * GitHub Releases auto-update controller.
 *
 * electron-updater (configured through electron-builder's `publish.github`
 * entry) does the download and NSIS hand-off. This module keeps a small,
 * serialisable state that the renderer can display and is injectable so the
 * state machine can be unit-tested without Electron or the network.
 */

function nowIso() { return new Date().toISOString(); }

/** electron-updater may give release notes as a string or an array of { note }. */
function normalizeReleaseNotes(notes) {
  let text = '';
  if (typeof notes === 'string') text = notes;
  else if (Array.isArray(notes)) {
    text = notes.map(item => {
      if (typeof item === 'string') return item;
      if (item && typeof item.note === 'string') return item.note;
      return '';
    }).filter(Boolean).join('\n\n');
  } else if (notes && typeof notes === 'object' && typeof notes.note === 'string') {
    text = notes.note;
  }
  // GitHub release bodies are Markdown and may contain HTML. The renderer uses
  // textContent, so stripping tags only removes noise such as <details>.
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 3000);
}

function friendlyUpdateError(error) {
  const source = error && typeof error === 'object' && 'message' in error ? error.message : error;
  const raw = String(source == null ? '' : source).replace(/\s+/g, ' ').trim();
  const lower = raw.toLowerCase();
  if (/net::|enotfound|econn|etimedout|timed out|socket|getaddrinfo|network|host/.test(lower)) {
    return '无法连接 GitHub 检查更新，请检查网络或代理后重试。';
  }
  if (/404|latest\.yml|cannot find|not found/.test(lower)) {
    return 'GitHub 上还没有这个版本的更新清单（latest.yml），请稍后重试，或到 GitHub Releases 手动下载安装包。';
  }
  if (/sha512|checksum|integrity/.test(lower)) {
    return '更新包校验失败，请重试，或到 GitHub Releases 手动下载安装包。';
  }
  if (/signature|code sign|certificate|not signed/.test(lower)) {
    return '更新包签名校验失败，请到 GitHub Releases 手动下载安装包。';
  }
  return raw ? `检查更新失败：${raw.slice(0, 240)}` : '检查更新失败，请稍后重试。';
}

function clampPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(100, Math.round(number)));
}

/**
 * @param {object} options
 * @param {{ isPackaged: boolean, getVersion: () => string }} options.app
 * @param {import('events').EventEmitter} options.updater electron-updater autoUpdater (or a fake)
 * @param {(state: object) => void} [options.onChange]
 * @param {() => boolean} [options.shouldAutoCheck]
 * @param {boolean} [options.disabled] QA / opt-out switch: never contact the network
 * @param {string} [options.platform]
 * @param {() => Date} [options.now]
 * @param {Function} [options.setTimer]
 * @param {Function} [options.clearTimer]
 * @param {Function} [options.scheduleImmediate]
 */
function createUpdateController({
  app,
  updater,
  onChange = () => {},
  shouldAutoCheck = () => true,
  disabled = false,
  platform = process.platform,
  now = () => new Date(),
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  scheduleImmediate = setImmediate
}) {
  const supported = !!app.isPackaged && !disabled && ['win32', 'darwin', 'linux'].includes(platform);
  const reason = disabled ? 'disabled' : !app.isPackaged ? 'dev' : !supported ? 'platform' : null;
  let autoTimer = null;
  let state = {
    status: supported ? 'idle' : 'unsupported',
    supported,
    reason,
    currentVersion: app.getVersion(),
    version: null,
    releaseName: '',
    releaseNotes: '',
    releaseDate: '',
    progress: null,
    error: null,
    checkedAt: null
  };

  function snapshot() {
    let progress = null;
    if (state.progress) progress = { ...state.progress };
    return { ...state, progress };
  }

  function update(patch) {
    state = { ...state, ...patch };
    try { onChange(snapshot()); } catch { /* UI listeners are best-effort */ }
    return snapshot();
  }

  function fail(error) {
    if (!supported) return snapshot();
    // Keep the discovered version so a failed download can still be retried.
    return update({ status: 'error', error: friendlyUpdateError(error) });
  }

  if (typeof updater.on === 'function') {
    updater.on('checking-for-update', () => {
      update({ status: 'checking', error: null, checkedAt: null });
    });
    updater.on('update-available', info => {
      const details = info || {};
      update({
        status: 'available',
        version: String(details.version || ''),
        releaseName: String(details.releaseName || ''),
        releaseNotes: normalizeReleaseNotes(details.releaseNotes),
        releaseDate: String(details.releaseDate || ''),
        error: null,
        checkedAt: nowIso()
      });
    });
    updater.on('update-not-available', info => {
      const details = info || {};
      update({
        status: 'up-to-date',
        version: String(details.version || state.currentVersion || ''),
        error: null,
        checkedAt: nowIso()
      });
    });
    updater.on('download-progress', progress => {
      const p = progress || {};
      update({
        status: 'downloading',
        error: null,
        progress: {
          percent: clampPercent(p.percent),
          transferred: Number(p.transferred) || 0,
          total: Number(p.total) || 0,
          bytesPerSecond: Number(p.bytesPerSecond) || 0
        }
      });
    });
    updater.on('update-downloaded', info => {
      const details = info || {};
      update({
        status: 'downloaded',
        version: String(details.version || state.version || ''),
        releaseNotes: details.releaseNotes ? normalizeReleaseNotes(details.releaseNotes) : state.releaseNotes,
        error: null,
        progress: { percent: 100, transferred: state.progress ? state.progress.total : 0, total: state.progress ? state.progress.total : 0, bytesPerSecond: 0 }
      });
    });
    updater.on('error', error => { fail(error); });
  }

  if (supported) {
    try {
      updater.autoDownload = false;
      updater.autoInstallOnAppQuit = true;
    } catch { /* fakes in tests may be read-only */ }
  }

  function getState() { return snapshot(); }

  async function checkForUpdates(manual = true) {
    if (!supported) return snapshot();
    if (state.status === 'checking' || state.status === 'downloading' || state.status === 'downloaded') return snapshot();
    update({ status: 'checking', error: null, checkedAt: null, manual: !!manual });
    try {
      if (typeof updater.checkForUpdates !== 'function') throw new Error('当前环境不支持自动更新');
      await updater.checkForUpdates();
    } catch (error) {
      // electron-updater also emits 'error' for most failures; avoid replacing
      // the friendly message produced by the event handler.
      if (state.status !== 'error') fail(error);
    }
    return snapshot();
  }

  /**
   * Start downloading an available update in the background. Resolves with
   * the immediate state; progress arrives through 'download-progress'.
   */
  function download() {
    if (!supported) return snapshot();
    if (state.status !== 'available' && state.status !== 'error') return snapshot();
    if (!state.version && state.status === 'error') return snapshot();
    update({ status: 'downloading', error: null, progress: { percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 } });
    try {
      const result = updater.downloadUpdate();
      if (result && typeof result.catch === 'function') result.catch(error => { fail(error); });
    } catch (error) {
      fail(error);
    }
    return snapshot();
  }

  /** Quit and hand off to the downloaded installer. Returns false if not ready. */
  function quitAndInstall() {
    if (!supported || state.status !== 'downloaded') return false;
    scheduleImmediate(() => {
      try { updater.quitAndInstall(false, true); } catch (error) { fail(error); }
    });
    return true;
  }

  function scheduleAutoCheck(delayMs = 5000) {
    if (!supported || !shouldAutoCheck()) return false;
    if (autoTimer) { try { clearTimer(autoTimer); } catch { /* ignore */ } autoTimer = null; }
    autoTimer = setTimer(() => {
      autoTimer = null;
      if (!supported || !shouldAutoCheck()) return;
      if (!['idle', 'up-to-date', 'error'].includes(state.status)) return;
      void checkForUpdates(false);
    }, Math.max(0, Number(delayMs) || 0));
    if (autoTimer && typeof autoTimer.unref === 'function') autoTimer.unref();
    return true;
  }

  function cancelAutoCheck() {
    if (autoTimer) { try { clearTimer(autoTimer); } catch { /* ignore */ } autoTimer = null; }
  }

  return { getState, checkForUpdates, download, quitAndInstall, scheduleAutoCheck, cancelAutoCheck, supported };
}

module.exports = {
  createUpdateController,
  normalizeReleaseNotes,
  friendlyUpdateError,
  clampPercent
};
