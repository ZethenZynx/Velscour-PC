import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const artifact = process.env.VELSCOUR_PAGES_ARTIFACT || process.argv[2];
if (!artifact) {
  console.log('Skipped stamped artwork validation outside a prepared Pages artifact.');
  process.exit(0);
}
const root = path.resolve(artifact);
if (!fs.existsSync(path.join(root, 'index.html'))) {
  console.log('Skipped stamped artwork validation outside a prepared Pages artifact.');
  process.exit(0);
}

const versionSource = fs.readFileSync(path.join(root, 'src/data/build-version.js'), 'utf8');
const buildId = versionSource.match(/GAME_BUILD_ID\s*=\s*['"](pages-[0-9a-f]{40})['"]/i)?.[1];
assert.ok(buildId, 'Pages artifact has a unique stamped build identifier');

// Importing the deployed registry executes the exact stamped manifest path and
// validation code that the browser loads during startup.
const registryModule = await import(pathToFileURL(path.join(root, 'src/data/equipment-artwork.mjs')).href);
const manifestModule = await import(pathToFileURL(path.join(root, 'src/data/equipment-artwork-runtime-manifest.js')).href);
const ids = registryModule.registeredEquipmentArtworkIds();
const manifestIds = manifestModule.EQUIPMENT_ARTWORK_RUNTIME_MANIFEST.map((record) => record.id);
assert.deepEqual([...ids].sort(), [...manifestIds].sort(), 'all authoritative artwork entries register at startup');
assert.equal(new Set(ids).size, ids.length, 'no generated artwork IDs collide');

let cacheBusted = 0;
for (const id of ids) {
  const record = registryModule.equipmentArtworkRecord(id);
  assert.ok(record, `${id} registered`);
  const assetUrl = new URL(record.url, 'https://pages-artifact.invalid/');
  assert.equal(assetUrl.searchParams.get('v'), buildId, `${id} keeps its Pages cache-busting stamp`);
  assert.equal(assetUrl.origin, 'https://pages-artifact.invalid');
  const assetPath = path.resolve(root, assetUrl.pathname.replace(/^\//, ''));
  assert.ok(assetPath.startsWith(`${root}${path.sep}`), `${id} remains inside the Pages artifact`);
  assert.ok(fs.existsSync(assetPath), `${id} points to a shipped asset`);
  const bytes = fs.readFileSync(assetPath);
  assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a', `${id} resolves to a PNG image`);
  assert.ok(bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0, `${id} has valid image dimensions`);
  cacheBusted++;
}

assert.equal(cacheBusted, manifestIds.length);
console.log(`Stamped Pages artwork startup passed: ${cacheBusted} versioned assets registered and present for ${buildId}.`);
