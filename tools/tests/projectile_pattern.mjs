import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { projectileAngleOffsets } from '../../src/game/projectile-pattern.mjs';
import { CLASS_SKILLS } from '../../src/data/skills.js';

const sorted = (angles) => [...angles].sort((a, b) => a - b);
const close = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} !== ${expected}`);
const spreadFor = (count) => Math.min(80, 10 + count * 5) * Math.PI / 180;

for (let bonus = 0; bonus <= 12; bonus++) {
  const total = 1 + bonus, step = bonus ? spreadFor(total) / (total - 1) : 0;
  const side = bonus % 2 ? -1 : 1;
  const offsets = projectileAngleOffsets({ baseCount: 1, bonusCount: bonus, spread: spreadFor(total), unmatchedSide: side });
  assert.equal(offsets.length, total, `one native projectile plus ${bonus} bonuses keeps its projectile count`);
  close(offsets[0], 0, `one native projectile plus ${bonus} bonuses preserves the center shot`);
  const expected = [0];
  for (let layer = 1; layer <= Math.floor(bonus / 2); layer++) expected.push(-layer * step, layer * step);
  if (bonus % 2) expected.push(side * spreadFor(total) / 2);
  assert.deepEqual(sorted(offsets), sorted(expected), `bonus distribution remains paired about aim at total ${total}`);
}

const oneBonusLeft = projectileAngleOffsets({ baseCount: 1, bonusCount: 1, spread: spreadFor(2), unmatchedSide: -1 });
const oneBonusRight = projectileAngleOffsets({ baseCount: 1, bonusCount: 1, spread: spreadFor(2), unmatchedSide: 1 });
assert.ok(oneBonusLeft[1] < 0 && oneBonusRight[1] > 0, 'unmatched side can alternate in either direction');

for (const baseCount of [2, 3, 4, 5]) {
  const spread = (10 + baseCount * 5) * Math.PI / 180;
  const original = projectileAngleOffsets({ baseCount, spread });
  for (const bonusCount of [1, 2, 3, 4]) {
    const extended = projectileAngleOffsets({ baseCount, bonusCount, spread, unmatchedSide: -1 });
    assert.equal(extended.length, baseCount + bonusCount, 'native multi-projectile count is preserved with additive bonuses');
    assert.deepEqual(extended.slice(0, baseCount), original, `native ${baseCount}-shot pattern does not move when adding ${bonusCount}`);
  }
}

const radialBase = projectileAngleOffsets({ baseCount: 4, ring: true });
const radialWithBonus = projectileAngleOffsets({ baseCount: 4, bonusCount: 3, ring: true });
assert.deepEqual(radialWithBonus.slice(0, 4), radialBase, 'radial attack keeps every original direction');
assert.equal(radialWithBonus.length, 7, 'radial pattern receives its additive projectiles');
assert.ok(radialWithBonus.every(Number.isFinite), 'radial pattern contains only finite angles');

const randomBase = projectileAngleOffsets({ baseCount: 2, random: true, spread: 0.6, randomValue: () => 0.75 });
const randomExtended = projectileAngleOffsets({ baseCount: 2, bonusCount: 3, random: true, spread: 0.6, randomValue: () => 0.75 });
assert.deepEqual(randomExtended.slice(0, 2), randomBase, 'random native pattern stays stable as bonuses are added');
assert.equal(randomExtended.length, 5, 'random pattern receives all additive projectiles');

let auditedSkillCount = 0;
for (const skills of Object.values(CLASS_SKILLS)) for (const skill of skills) {
  if (skill.kind !== 'proj') continue;
  auditedSkillCount++;
  const baseCount = Math.max(1, Math.floor(skill.m.n || 1));
  const nativeSpread = (skill.m.spread ?? (baseCount > 1 ? Math.min(80, 10 + baseCount * 5) : 0)) * Math.PI / 180;
  const base = projectileAngleOffsets({ baseCount, spread: nativeSpread, ring: !!skill.m.ring, random: !!skill.m.rand, randomValue: () => 0.5 });
  for (const bonusCount of [1, 2, 3, 4]) {
    const spreadCount = skill.m.rand || skill.m.ring || baseCount > 1 ? baseCount : baseCount + bonusCount;
    const spread = (skill.m.spread ?? (spreadCount > 1 ? Math.min(80, 10 + spreadCount * 5) : 0)) * Math.PI / 180;
    const extended = projectileAngleOffsets({ baseCount, bonusCount, spread, ring: !!skill.m.ring, random: !!skill.m.rand, randomValue: () => 0.5 });
    assert.equal(extended.length, baseCount + bonusCount, `${skill.classId}/${skill.name}: all projectile bonuses are additive`);
    assert.deepEqual(extended.slice(0, baseCount), base, `${skill.classId}/${skill.name}: bonus preserves its native pattern`);
    assert.ok(extended.every(Number.isFinite), `${skill.classId}/${skill.name}: every firing angle is finite`);
    if (baseCount === 1 && !skill.m.ring && !skill.m.rand) close(extended[0], 0, `${skill.classId}/${skill.name}: original shot remains on aim`);
  }
}
assert.ok(auditedSkillCount > 0, 'projectile abilities are registered in the class skill registry');

const runtime = await readFile(new URL('../../src/game/skillrun.js', import.meta.url), 'utf8');
assert.match(runtime, /import \{ projectileAngleOffsets \} from '\.\/projectile-pattern\.mjs'/, 'projectile casting uses the tested angle helper');
assert.match(runtime, /projectileAngleOffsets\(\{ baseCount, bonusCount, spread, ring: !!m\.ring, random: !!m\.rand/, 'standard casting passes native pattern and all bonus sources to helper');
assert.match(runtime, /sideBySkill\[sideKey\] = -unmatchedSide/, 'consecutive uneven fans alternate their unmatched side per skill');
assert.match(runtime, /tx: tx \+ \(m\.lob && i > 0 \? rand\(-1, 1\) : 0\), ty: ty \+ \(m\.lob && i > 0 \? rand\(-1, 1\) : 0\)/, 'the original lob projectile remains aimed at the selected target');

console.log(`PASS: additive projectile angles preserve the aim-line shot, balance odd/even fans, keep native/radial/random patterns across ${auditedSkillCount} registered projectile skills, and alternate unmatched sides.`);
