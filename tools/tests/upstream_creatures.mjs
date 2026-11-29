// Focused automated regressions for the selective 3D creature / Carrion Grub import.
// Run with: node --experimental-loader=./tools/tests/esm-src-loader.mjs tools/tests/upstream_creatures.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SKILLS } from '../../src/data/skills.js';
import { SUMMONS } from '../../src/data/summons.js';
import { GRUB_KINDS, HATCH, GRUB_MAX, grubCount, grubDef, rouseBrood } from '../../src/game/carriongrubs.js';
import { hasBeastLook, registerBeastLook, drawBeastLook } from '../../src/gfx/beastlooks.js';

assert.equal(GRUB_MAX, 7);
assert.deepEqual(HATCH, ['white', 'orange', 'pink', 'yellow', 'green', 'brown']);
assert.deepEqual(GRUB_KINDS, ['white', 'yellow', 'green', 'orange', 'brown', 'pink']);
assert.equal(SKILLS['carrion_witch.3.4'].name, 'Gravecall', 'existing Gravecall keeps its stable skill id');
const grubSkill = SKILLS['carrion_witch.3.9'];
assert.equal(grubSkill?.name, 'Carrion Grubs');
assert.equal(grubSkill.gridRow, 3, 'new row is displayed without renumbering existing skills');
assert.equal(grubSkill.row, 2, 'new row uses bounded rank scaling/level requirements');
assert.equal(grubSkill.m.n, 3);
assert.equal(grubSkill.m.max, GRUB_MAX);

for (const kind of GRUB_KINDS) {
  assert.equal(SUMMONS['grub_' + kind]?.grub, kind, `specialized summon definition: ${kind}`);
  assert.ok(hasBeastLook('grub_' + kind), `shared 3D look registration: ${kind}`);
}
for (const key of ['whelp', 'wyvern', 'frostwyrm', 'elderwyrm', 'phoenix', 'raven']) assert.ok(hasBeastLook(key), `3D bird/dragon visual registration: ${key}`);
assert.ok(SUMMONS.grub?.grubs, 'root summon is marked for deterministic brood selection');
assert.equal(SUMMONS.grub?.look?.icon3d, 'grub', 'Carrion Grubs use the included portrait in the skill tree');

const owner = { world: { time: 0 } };
owner._grubs = new Set();
const selected = [];
for (const kind of [...HATCH, 'white']) {
  const [key, def] = grubDef(owner);
  assert.equal(key, 'grub_' + kind, `hatching selects ${kind} in order`);
  assert.equal(def, SUMMONS[key]);
  selected.push(key);
  owner._grubs.add({ owner, world: owner.world, dead: false, grub: { kind } });
}
assert.equal(grubCount(owner), 7);
assert.deepEqual(grubDef(owner), [null, null], 'a full brood cannot exceed seven');
const oldBrood = [...owner._grubs];
for (const g of oldBrood) Object.assign(g, { hp: 50, maxHp: 100, heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); }, grub: { ...g.grub, cds: { pulse: 2 }, glow: 0 } });
assert.equal(rouseBrood(owner), true, 'casting at the cap invigorates instead of replacing a grub');
for (const g of oldBrood) { assert.equal(g.hp, 70); assert.equal(g.grub.cds.pulse, 0.5); assert.equal(g.grub.glow, 1); }
assert.equal(owner._grubs.size, 7, 'invigoration preserves all seven existing entities');

const originalWarn = console.warn;
console.warn = () => {};
registerBeastLook(['test-throwing-look'], () => { throw new Error('expected test error'); });
const fakeCtx = { save() {}, restore() {} };
assert.equal(drawBeastLook(fakeCtx, { summonKey: 'test-throwing-look' }), false, 'renderer failure selects the 2D fallback path');
console.warn = originalWarn;
assert.ok(hasBeastLook('grub_white'), 'a failed extension does not clear shared registrations');

const assets = new URL('../../assets/models/beasts/', import.meta.url);
async function glb(name) {
  const b = await readFile(new URL(name + '.glb', assets));
  assert.equal(b.toString('ascii', 0, 4), 'glTF');
  assert.equal(b.readUInt32LE(4), 2);
  let off = 12;
  while (off < b.length) {
    const len = b.readUInt32LE(off), type = b.readUInt32LE(off + 4);
    if (type === 0x4e4f534a) return JSON.parse(b.subarray(off + 8, off + 8 + len).toString());
    off += 8 + len;
  }
  throw new Error(`missing JSON chunk in ${name}.glb`);
}
for (const name of ['grub', 'dragon', 'dragon_wyvern', 'dragon_frost', 'dkwings', 'raven', 'voodoodoll']) {
  const model = await glb(name);
  assert.ok(model.nodes?.length, `${name} has nodes`);
  assert.ok(model.meshes?.length, `${name} has meshes`);
  assert.ok(model.animations?.length, `${name} has animation clips`);
}
const grubModel = await glb('grub');
for (const clip of ['idle', 'slither', 'slither_fast', 'bite', 'slam', 'whip', 'spit', 'barrage', 'lob', 'pulse', 'heal', 'ward', 'death']) {
  assert.ok(grubModel.animations.some((a) => a.name === clip), `grub clip ${clip}`);
}
const dollModel = await glb('voodoodoll');
for (const clip of ['idle', 'squeeze', ...Array.from({ length: 8 }, (_, i) => 'jab' + (i + 1))]) {
  assert.ok(dollModel.animations.some((a) => a.name === clip), `voodoo doll clip ${clip}`);
}
const dragonModel = await glb('dragon');
for (const clip of ['fly', 'fly_hover', 'hover_breath_hold', 'roar', 'death_air']) {
  assert.ok(dragonModel.animations.some((a) => a.name === clip), `dragon clip ${clip}`);
}
const wingModel = await glb('dkwings');
for (const clip of ['rest', 'idle', 'spread', 'flap', 'dash']) {
  assert.ok(wingModel.animations.some((a) => a.name === clip), `Dragon Knight wing clip ${clip}`);
}
for (const file of ['grub_yellow.webp', 'grub_yellow_glow.webp', 'grub_green.webp', 'grub_green_glow.webp', 'grub_orange.webp', 'grub_orange_glow.webp', 'grub_brown.webp', 'grub_brown_glow.webp', 'grub_pink.webp', 'grub_pink_glow.webp', 'dragon_whelp.webp']) {
  assert.ok((await readFile(new URL(file, assets))).length > 1000, `texture exists and is non-empty: ${file}`);
}
assert.ok((await readFile(new URL('../../assets/models/beasts/icons/grub.webp', import.meta.url))).length > 1000, 'Carrion Grubs skill portrait is present');

const monsterSrc = await readFile(new URL('../../src/game/monster.js', import.meta.url), 'utf8');
const renderSrc = await readFile(new URL('../../src/game/render.js', import.meta.url), 'utf8');
const creatureSrc = await readFile(new URL('../../src/game/creature.js', import.meta.url), 'utf8');
const grubDrawSrc = await readFile(new URL('../../src/gfx/grubs3d.js', import.meta.url), 'utf8');
const skillsUiSrc = await readFile(new URL('../../src/ui/skills.js', import.meta.url), 'utf8');
const iconsSrc = await readFile(new URL('../../src/ui/icons.js', import.meta.url), 'utf8');
const witchSrc = await readFile(new URL('../../src/game/sigs/witch.js', import.meta.url), 'utf8');
const beastRendererSrc = await readFile(new URL('../../src/gfx/beasts3d.js', import.meta.url), 'utf8');
assert.match(monsterSrc, /if \(this\.grub\) return grubUpdate\(this, dt\)/);
assert.match(monsterSrc, /if \(SUMMONS\[key\] && SUMMONS\[key\]\.grubs\) \{ \[key, def\] = grubDef\(p\)/);
assert.match(creatureSrc, /drawBeastLook\(ctx, this\)/);
assert.match(creatureSrc, /this\.drawOverhead\(ctx, px, top - 4, barWidth\)/, 'the common Creature path draws overlays after shared 3D looks return');
assert.match(grubDrawSrc, /m\.screenBarWidth = k \* 1\.8/, 'grubs provide their projected health-bar width to Creature.draw');
assert.doesNotMatch(grubDrawSrc, /m\.drawOverhead\(/, 'grub overlays are not duplicated inside the family callback');
assert.match(grubDrawSrc, /fallbackGrub\(ctx, px, py/);
assert.match(renderSrc, /flushBeasts\(\)/);
assert.match(renderSrc, /drawBehindOwner\(ctx, behind, o\);\s*o\.draw\(ctx\)/);
assert.match(skillsUiSrc, /sk\.gridRow \?\? sk\.row/);
assert.match(skillsUiSrc, /Math\.min\(2, r\)/);
assert.match(iconsSrc, /look\.icon3d/);
assert.match(iconsSrc, /GAME_BUILD_ID/);
assert.match(beastRendererSrc, /ASSET_VERSION = '\?v=' \+ encodeURIComponent\(GAME_BUILD_ID\)/);
assert.match(beastRendererSrc, /BASE \+ id \+ '\.glb' \+ ASSET_VERSION/);
assert.match(beastRendererSrc, /BASE \+ id \+ '_' \+ skin \+ '\.webp' \+ ASSET_VERSION/);
assert.match(monsterSrc, /preloadDragons\(key\); preloadBirds\(key\)/, 'dragon and raven assets begin loading when their summons are created');
assert.match(witchSrc, /s\.jab = \{ slot: s\.pins\.length - 1, t: 0 \}/);
assert.match(witchSrc, /clip: s\.squeeze > 0 \? 'squeeze' : 'idle'/);
assert.match(witchSrc, /jab: s\.squeeze > 0 \? null : s\.jab/);

console.log(JSON.stringify({
  hatching: selected, maxBrood: GRUB_MAX, fullBroodInvigoration: '7/7 healed 20%, pulse prepared',
  modelAnimations: ['grub', ...['dragon', 'dragon_wyvern', 'dragon_frost', 'dkwings', 'raven', 'voodoodoll']],
  fallbackAndHealthBarPath: 'passed', saveSafeSkillIds: ['carrion_witch.3.4', 'carrion_witch.3.9'],
}, null, 2));
