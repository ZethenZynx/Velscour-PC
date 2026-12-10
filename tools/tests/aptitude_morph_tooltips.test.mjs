import test from 'node:test';
import assert from 'node:assert/strict';
import { CLASS_SKILLS } from '../../src/data/skills.js';
import { TALENTS, morphMatchesSkill, skillMorphFor } from '../../src/data/talents.js';
import { aptitudeMorphTooltip } from '../../src/ui/aptitude-morph-tooltip.mjs';

test('Aptitude Morph tooltips format each relevant named effect and rank across all classes', () => {
  const classIds = Object.keys(CLASS_SKILLS);
  assert.equal(classIds.length, 19);
  const perClass = new Map(classIds.map((id) => [id, 0]));
  let resolvedMorphs = 0;

  for (const node of Object.values(TALENTS).filter((entry) => entry.morph)) {
    const rank = Math.min(2, node.maxRank || 1);
    const player = {
      classId: node.classId,
      st: { talentMorphs: [{ name: node.name, el: node.el, rank, morph: node.morph }] },
      morphCache: new Map(),
    };
    const skills = CLASS_SKILLS[node.classId].filter((skill) => morphMatchesSkill(node.morph, skill));
    assert.ok(skills.length, `${node.id} targets at least one current class ability`);
    const expectedEffect = typeof node.morph.label === 'function' ? node.morph.label(rank) : node.morph.label;
    assert.equal(typeof expectedEffect, 'string');
    assert.ok(expectedEffect.trim(), `${node.id} has a readable effect description`);

    for (const skill of skills) {
      const resolved = skillMorphFor(player, skill);
      const html = aptitudeMorphTooltip(resolved);
      const readable = html.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      assert.ok(readable.includes(node.name), `${node.id}/${skill.name}: morph name is present`);
      assert.ok(readable.includes(`Rank ${rank}`), `${node.id}/${skill.name}: current rank is present`);
      assert.ok(readable.includes(expectedEffect), `${node.id}/${skill.name}: rank-scaled effect is present`);
      assert.doesNotMatch(html, /\[object Object\]|\bundefined\b|\bNaN\b/);
      perClass.set(node.classId, perClass.get(node.classId) + 1);
      resolvedMorphs++;
    }
  }

  assert.ok(resolvedMorphs > 0);
  for (const [classId, count] of perClass) assert.ok(count > 0, `${classId} morphs are covered`);
});

test('tooltip formatter safely omits absent or malformed morph descriptions', () => {
  assert.equal(aptitudeMorphTooltip(null), '');
  assert.equal(aptitudeMorphTooltip({ labels: [{ name: { bad: true }, text: 'bad' }, { name: 'Missing effect', text: undefined }] }), '');
  const html = aptitudeMorphTooltip({ labels: [{ name: '<Aptitude>', rank: 1, text: 'Adds <2> bolts & damage' }] });
  assert.match(html, /&lt;Aptitude&gt;/);
  assert.match(html, /Adds &lt;2&gt; bolts &amp; damage/);
  assert.doesNotMatch(html, /\[object Object\]|\bundefined\b|\bNaN\b/);
});
