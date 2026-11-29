// Backward-compatible test filename; Contact Velscour now accepts only registry passwords.
import assert from 'node:assert/strict';
import { CONTACT_VELSCOUR_REGISTRY, resolveContactPassword, validateContactPasswordRegistry } from '../../src/game/velscourcheats.js';
import { BIOME_BY_ID } from '../../src/data/biomes.js';

assert.deepEqual(validateContactPasswordRegistry(), []);
for (const entry of CONTACT_VELSCOUR_REGISTRY.entries) {
  assert.ok(BIOME_BY_ID[entry.biomeId], `${entry.password} has a registered environment`);
  assert.equal(resolveContactPassword(entry.password), entry);
}
for (const entry of [...CONTACT_VELSCOUR_REGISTRY.functions, ...CONTACT_VELSCOUR_REGISTRY.bosses]) {
  assert.equal(resolveContactPassword(entry.password), entry);
}
assert.equal(resolveContactPassword('The Great Hunt'), null, 'display names are not accepted');
assert.equal(resolveContactPassword('hunt fen'), null, 'the retired free-text region syntax is not accepted');
console.log(`PASS: ${CONTACT_VELSCOUR_REGISTRY.entries.length} environments and variants, ${CONTACT_VELSCOUR_REGISTRY.functions.length} commands, ${CONTACT_VELSCOUR_REGISTRY.bosses.length} finale bosses; no legacy aliases.`);
