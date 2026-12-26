import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  createUpdateController, normalizeReleaseNotes, friendlyUpdateError, clampPercent
} = require('../src/main/updater.js');

class FakeUpdater extends EventEmitter {
  constructor() {
    super();
    this.autoDownload = true;
    this.autoInstallOnAppQuit = false;
    this.checkCalls = 0;
    this.downloadCalls = 0;
    this.installed = [];
    this.checkImpl = async () => {
      this.emit('checking-for-update');
      this.emit('update-available', {
        version: '1.3.0',
        releaseName: '小鹿绘境 v1.3.0',
        releaseNotes: '<p>New things</p>\n\n- a\n- b',
        releaseDate: '2026-12-26T00:00:00.000Z'
      });
    };
  }
  async checkForUpdates() { this.checkCalls++; return this.checkImpl(); }
  async downloadUpdate() {
    this.downloadCalls++;
    this.emit('download-progress', { percent: 42.4, transferred: 1000, total: 2000, bytesPerSecond: 100 });
    return [];
  }
  quitAndInstall(silent, runAfter) { this.installed.push([silent, runAfter]); }
}

const packagedApp = { isPackaged: true, getVersion: () => '1.2.0' };

test('updater: available → downloading → downloaded → install state machine', async () => {
  const changes = [];
  const fake = new FakeUpdater();
  const controller = createUpdateController({
    app: packagedApp, updater: fake, platform: 'win32', scheduleImmediate: fn => fn(),
    onChange: state => changes.push(state)
  });

  assert.equal(controller.getState().status, 'idle');
  assert.equal(controller.getState().currentVersion, '1.2.0');
  assert.equal(controller.supported, true);
  assert.equal(fake.autoDownload, false);
  assert.equal(fake.autoInstallOnAppQuit, true);

  const checked = await controller.checkForUpdates(true);
  assert.equal(checked.status, 'available');
  assert.equal(checked.version, '1.3.0');
  assert.equal(checked.releaseNotes, 'New things\n\n- a\n- b');
  assert.ok(checked.checkedAt);
  assert.equal(checked.error, null);
  assert.ok(changes.some(state => state.status === 'checking'));
  assert.equal(fake.checkCalls, 1);

  const started = controller.download();
  assert.equal(started.status, 'downloading');
  assert.equal(started.progress.percent, 42);
  assert.equal(started.progress.transferred, 1000);
  assert.equal(fake.downloadCalls, 1);

  fake.emit('update-downloaded', { version: '1.3.0' });
  const downloaded = controller.getState();
  assert.equal(downloaded.status, 'downloaded');
  assert.equal(downloaded.progress.percent, 100);
  assert.equal(downloaded.error, null);

  assert.equal(controller.quitAndInstall(), true);
  assert.deepEqual(fake.installed, [[false, true]]);
});

test('updater: dev / disabled builds report unsupported and never call the updater', async () => {
  const fake = new FakeUpdater();
  const dev = createUpdateController({
    app: { isPackaged: false, getVersion: () => '1.2.0' }, updater: fake, platform: 'win32'
  });
  assert.equal(dev.getState().status, 'unsupported');
  assert.equal(dev.getState().reason, 'dev');
  await dev.checkForUpdates(true);
  assert.equal(fake.checkCalls, 0);
  assert.equal(dev.download().status, 'unsupported');
  assert.equal(dev.quitAndInstall(), false);

  const disabled = createUpdateController({
    app: packagedApp, updater: fake, platform: 'win32', disabled: true
  });
  assert.equal(disabled.getState().status, 'unsupported');
  assert.equal(disabled.getState().reason, 'disabled');
});

test('updater: up-to-date, network errors and updater events map to friendly state', async () => {
  const fake = new FakeUpdater();
  fake.checkImpl = async () => {
    fake.emit('checking-for-update');
    fake.emit('update-not-available', { version: '1.2.0' });
  };
  const controller = createUpdateController({ app: packagedApp, updater: fake, platform: 'win32' });
  const state = await controller.checkForUpdates(true);
  assert.equal(state.status, 'up-to-date');
  assert.equal(state.error, null);
  assert.ok(state.checkedAt);
  assert.equal(controller.quitAndInstall(), false);

  const failing = new FakeUpdater();
  failing.checkImpl = async () => {
    failing.emit('checking-for-update');
    throw new Error('net::ERR_CONNECTION_RESET');
  };
  const errored = createUpdateController({ app: packagedApp, updater: failing, platform: 'win32' });
  const errorState = await errored.checkForUpdates(true);
  assert.equal(errorState.status, 'error');
  assert.match(errorState.error, /无法连接 GitHub/);
  assert.equal(errored.download().status, 'error'); // no discovered version to download yet

  const emitted = new FakeUpdater();
  const emittedController = createUpdateController({ app: packagedApp, updater: emitted, platform: 'win32' });
  emitted.emit('error', new Error('sha512 checksum mismatch'));
  assert.equal(emittedController.getState().status, 'error');
  assert.match(emittedController.getState().error, /校验失败/);
});

test('updater: auto-check respects the preference and the timer', async () => {
  const fake = new FakeUpdater();
  let scheduled = null;
  let enabled = false;
  const controller = createUpdateController({
    app: packagedApp, updater: fake, platform: 'win32',
    shouldAutoCheck: () => enabled,
    setTimer: (fn, delay) => { scheduled = { fn, delay }; return { unref() {} }; },
    clearTimer: () => {}
  });
  assert.equal(controller.scheduleAutoCheck(4000), false);
  assert.equal(scheduled, null);
  enabled = true;
  assert.equal(controller.scheduleAutoCheck(4000), true);
  assert.equal(scheduled.delay, 4000);
  scheduled.fn();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(fake.checkCalls, 1);
  assert.equal(controller.getState().status, 'available');
  assert.equal(fake.autoDownload, false);
});

test('updater: release notes and error helpers sanitise their input', () => {
  assert.equal(normalizeReleaseNotes('<b>Fix</b> bug\n\n\n\nMore'), 'Fix bug\n\nMore');
  assert.equal(normalizeReleaseNotes([{ version: '1.2.0', note: 'First' }, { note: 'Second' }]), 'First\n\nSecond');
  assert.equal(normalizeReleaseNotes(null), '');
  assert.equal(normalizeReleaseNotes({ note: 'Solo' }), 'Solo');
  assert.equal(clampPercent(42.4), 42);
  assert.equal(clampPercent(120), 100);
  assert.equal(clampPercent(-3), 0);
  assert.equal(clampPercent('nope'), 0);
  assert.match(friendlyUpdateError(new Error('404 latest.yml not found')), /latest\.yml/);
  assert.match(friendlyUpdateError(new Error('sha512 checksum mismatch')), /校验失败/);
  assert.match(friendlyUpdateError(new Error('Could not get code signature for running application')), /签名校验失败/);
  assert.equal(friendlyUpdateError(new Error('')), '检查更新失败，请稍后重试。');
});
