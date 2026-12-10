import assert from 'node:assert/strict';
import { CLASS_SKILLS, describe, skillBaseDamage } from '../../src/data/skills.js';
import { readFile } from 'node:fs/promises';

const teleport = CLASS_SKILLS.wizard.find((skill) => skill.name === 'Teleport');
assert.ok(teleport, 'Wizard Teleport exists');
assert.equal(teleport.kind, 'blink');
assert.equal(teleport.el, 'light');
assert.equal(teleport.m.arcDamage, true);
assert.equal(describe(teleport, 1, [10, 20]), 'Teleport to the target location, unleashing an arc of lightning that damages enemies along your path.');
assert.ok(skillBaseDamage(teleport, 20) > skillBaseDamage(teleport, 1), 'Teleport Lightning damage scales with rank');

const movement = Object.values(CLASS_SKILLS).flat().filter((skill) => skill.kind === 'blink' && skill.id !== teleport.id);
assert.ok(movement.length > 0);
for (const skill of movement) assert.doesNotMatch(describe(skill, 1, [10, 20]), /arc of lightning/, `${skill.name} retains its own blink description`);
for (const skill of Object.values(CLASS_SKILLS).flat().filter((entry) => ['blink', 'dash', 'leap'].includes(entry.kind) && !entry.m.arcDamage)) {
  const text = describe(skill, 1, [113, 127]);
  assert.match(text, /113(?:–|-)127/, `${skill.name} already exposes its current damage range in its movement description`);
}

const runtime = await readFile(new URL('../../src/game/skillrun.js', import.meta.url), 'utf8');
const blink = runtime.slice(runtime.indexOf("case 'blink': {"), runtime.indexOf("case 'summon':", runtime.indexOf("case 'blink': {")));
assert.match(blink, /teleported && m\.arcDamage/, 'damage only occurs after an actual landing displacement');
assert.match(blink, /lineTargets\(w, p\.team, sx, sy, x, y/, 'path enemies use the shared one-pass segment query');
assert.match(blink, /hit\(p, target, roll\(dmg\), 'light', \{ \.\.\.o, noArc: true \}\)/, 'each path target receives a single Lightning hit without secondary arcs');
assert.match(runtime, /lineTargets, coneTargets/);

const ui = await readFile(new URL('../../src/ui/skills.js', import.meta.url), 'utf8');
assert.match(ui, /const currentDamageLine = \(sk, dmg, E\) => sk\?\.m\?\.arcDamage && dmg/, 'only Teleport needs a separate line because its approved description is non-numeric');
assert.match(ui, /Damage: <b style="color:\$\{E\.glow\}"\>\$\{dmg\[0\]\}-\$\{dmg\[1\]\} \$\{escapeHtml\(E\.name\)\} damage<\/b>/, 'current damage range uses the same calculated range and elemental damage color');
assert.equal((ui.match(/currentDamageLine\(sk, dmg,/g) || []).length, 3, 'skill details, tree tooltips, and action-bar skill tooltips show current Teleport damage');
console.log('Wizard Teleport Lightning description, rank scaling, successful-path gating and damage tooltip verified.');
