import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { isManagedAssetName, collectReferencedAssets, collectRemovedAssetCandidates, findOrphanAssetNames } = require('../src/main/asset-gc.js');

test('asset-gc: references include generated images, thumbnails and uploaded reference files', () => {
  const records = [
    {
      id: 'rec-1', file: 'img-a.png', thumbFile: 'thumb-a.png',
      sources: [
        { kind: 'upload', file: 'up-a.jpg', thumbFile: 'thumb-up-a.png', name: 'photo' },
        { kind: 'record', recordId: 'rec-0', file: 'img-parent.png' }
      ]
    },
    { id: 'rec-2', file: 'img-b.jpg', thumbFile: 'thumb-b.png', sources: null, source: { kind: 'upload', file: 'up-b.webp', thumbFile: 'thumb-up-b.png' } }
  ];
  const referenced = collectReferencedAssets(records);
  for (const name of ['img-a.png', 'thumb-a.png', 'up-a.jpg', 'thumb-up-a.png', 'img-parent.png', 'img-b.jpg', 'thumb-b.png', 'up-b.webp', 'thumb-up-b.png']) {
    assert.equal(referenced.has(name), true, name);
  }
  assert.equal(referenced.has('img-other.png'), false);
  assert.deepEqual(collectReferencedAssets(null), new Set());
});

test('asset-gc: deleting a record owns its uploads and thumbnails, but not another record\'s image', () => {
  const record = {
    file: 'img-a.png', thumbFile: 'thumb-a.png',
    sources: [
      { kind: 'upload', file: 'up-a.jpg', thumbFile: 'thumb-up-a.png' },
      { kind: 'record', recordId: 'rec-0', file: 'img-parent.png' }
    ]
  };
  const candidates = collectRemovedAssetCandidates(record);
  assert.deepEqual([...candidates].sort(), ['img-a.png', 'thumb-a.png', 'thumb-up-a.png', 'up-a.jpg'].sort());
  assert.equal(candidates.has('img-parent.png'), false, 'parent record image must never be deleted with its child');
  assert.equal(collectRemovedAssetCandidates({ file: 'outside.txt' }).size, 0);
  assert.equal(isManagedAssetName('up-a.jpg'), true);
  assert.equal(isManagedAssetName('img-2.6.png'), true);
  assert.equal(isManagedAssetName('notes.txt'), false);
  assert.equal(isManagedAssetName('thumbs.db'), false);
  assert.equal(isManagedAssetName('thumb-bad.svg'), false);
  assert.equal(isManagedAssetName('../up-a.jpg'), false);
});

test('asset-gc: orphan detection keeps every referenced upload/thumb and ignores unmanaged files', () => {
  const records = [{
    file: 'img-a.png', thumbFile: 'thumb-a.png',
    sources: [{ kind: 'upload', file: 'up-a.jpg', thumbFile: 'thumb-up-a.png' }]
  }];
  const files = [
    'img-a.png', 'thumb-a.png', 'up-a.jpg', 'thumb-up-a.png',
    'img-old.png', 'thumb-old.png', 'up-old.jpg', 'thumb-up-old.png',
    'notes.txt', 'thumbs.db', 'thumb-bad.svg'
  ];
  assert.deepEqual(findOrphanAssetNames(files, records).sort(), ['img-old.png', 'thumb-old.png', 'thumb-up-old.png', 'up-old.jpg'].sort());
  // An empty library (as after the user deletes all works) has no legitimate assets left.
  assert.deepEqual(findOrphanAssetNames(['img-old.png', 'thumb-old.png', 'up-old.jpg', 'thumb-up-old.png'], []).sort(), ['img-old.png', 'thumb-old.png', 'thumb-up-old.png', 'up-old.jpg'].sort());
});
