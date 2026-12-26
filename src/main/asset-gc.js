'use strict';

/**
 * Pure helpers for finding and deleting local asset files that are no longer
 * referenced by any library record.
 *
 * Assets created by the app:
 *   img-<uuid>.<ext>    generated image
 *   up-<uuid>.<ext>     user-uploaded reference image
 *   thumb-<uuid>.png    thumbnail of either
 */

const MANAGED_ASSET_RE = /^(?:img|up|thumb)-[A-Za-z0-9.-]+\.(?:png|jpe?g|webp)$/i;

function isManagedAssetName(name) {
  return typeof name === 'string' && MANAGED_ASSET_RE.test(name);
}

function sourcesOf(record) {
  if (!record) return [];
  return [...(Array.isArray(record.sources) ? record.sources : []), record.source].filter(Boolean);
}

/** Every asset file name that must be kept because a record still uses it. */
function collectReferencedAssets(records) {
  const referenced = new Set();
  for (const record of Array.isArray(records) ? records : []) {
    if (!record) continue;
    if (record.file) referenced.add(record.file);
    if (record.thumbFile) referenced.add(record.thumbFile);
    for (const source of sourcesOf(record)) {
      if (source.file) referenced.add(source.file);
      if (source.thumbFile) referenced.add(source.thumbFile);
    }
  }
  return referenced;
}

/**
 * Asset files that may be removed together with this record. Only uploaded
 * references are owned here; a source of kind "record" points at another
 * record's image and is handled by that record's own file lifecycle.
 */
function collectRemovedAssetCandidates(record) {
  const names = new Set();
  if (!record) return names;
  for (const name of [record.file, record.thumbFile]) {
    if (name && isManagedAssetName(name)) names.add(name);
  }
  for (const source of sourcesOf(record)) {
    const uploaded = source.kind === 'upload' || String(source.file || '').startsWith('up-');
    if (!uploaded) continue;
    if (source.file && isManagedAssetName(source.file)) names.add(source.file);
    if (source.thumbFile && isManagedAssetName(source.thumbFile)) names.add(source.thumbFile);
  }
  return names;
}

/** Managed asset files not referenced by any record. */
function findOrphanAssetNames(fileNames, records) {
  const referenced = collectReferencedAssets(records);
  return (Array.isArray(fileNames) ? fileNames : []).filter(name => isManagedAssetName(name) && !referenced.has(name));
}

module.exports = {
  isManagedAssetName,
  collectReferencedAssets,
  collectRemovedAssetCandidates,
  findOrphanAssetNames
};
