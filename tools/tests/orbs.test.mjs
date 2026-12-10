import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { assignOrbRank, orbCoreCacheKey, orbCoreColors, orbDescription, orbEffects, orbName, orbRankAtDepth, ORB_COLORS, ORB_DROP_PROFILE, ORB_KIND_BY_TYPE, ORB_PROGRESSION, ORB_RANK_MAX } from '../../src/data/orbs.mjs';

const root = resolve(import.meta.dirname, '../..');

test('all orb types share the potion 20-rank depth brackets', () => {
  assert.equal(ORB_RANK_MAX, 20);
  for (let rank = 1; rank <= 20; rank++) {
    const start = 1 + (rank - 1) * 25;
    assert.equal(orbRankAtDepth(start), rank);
    assert.equal(orbRankAtDepth(start + 24), rank);
  }
  assert.equal(orbRankAtDepth(476), 20);
  assert.equal(orbRankAtDepth(10000), 20);
  const found = { kind: 'orb_hp' };
  assert.equal(assignOrbRank(found, 476), true);
  assert.equal(found.rank, 20);
  assert.equal(assignOrbRank(found, 1), false, 'restored orb rank is retained');
  assert.equal(found.rank, 20);
  assert.equal(assignOrbRank({ kind: 'gold' }, 476), false);
  for (const kind of Object.values(ORB_KIND_BY_TYPE)) {
    for (let depth = 1; depth <= 500; depth++) {
      const freshDrop = { kind };
      assert.equal(assignOrbRank(freshDrop, depth), true);
      assert.equal(freshDrop.rank, orbRankAtDepth(depth), `${kind} at depth ${depth} must use only the highest eligible rank`);
    }
  }
});

test('rank restoration and Fury duration stay bounded and use established potion progression', () => {
  assert.equal(orbEffects('orb_hp', 1).life, 0.20);
  assert.equal(orbEffects('orb_hp', 20).life, 0.39);
  assert.equal(orbEffects('orb_mp', 1).mana, 0.15);
  assert.ok(Math.abs(orbEffects('orb_mp', 20).mana - 0.34) < 1e-12);
  assert.equal(orbEffects('orb_rejuv', 1).life, 0.35);
  assert.ok(Math.abs(orbEffects('orb_rejuv', 20).mana - 0.4925) < 1e-12);
  assert.equal(orbEffects('orb_fury', 1).duration, 15);
  assert.equal(orbEffects('orb_fury', 20).duration, 24.5);
  assert.equal(orbEffects('orb_fury', 20).attackSpeed, 30);
  assert.equal(ORB_PROGRESSION.length, 20);
  assert.match(orbDescription('orb_fury', 20), /24\.5 seconds/);
  assert.match(orbName('orb_rejuv', 20), /Rank XX/);
});

test('orb artwork manifest registers exactly twenty shared transparent base frames', () => {
  const manifest = JSON.parse(readFileSync(resolve(root, 'assets/ui/orbs/artwork-manifest.json'), 'utf8'));
  assert.equal(manifest.version, 2);
  assert.equal(manifest.sourceCell, 418);
  assert.equal(manifest.transparentPadding, 80);
  assert.equal(manifest.frameSize, 133);
  assert.deepEqual(manifest.frameSourceOrder, [1,10,11,2,4,3,5,6,12,13,14,7,15,16,8,17,18,19,9,20]);
  assert.equal(manifest.coreTexture.path, 'assets/ui/actionbar-theme/orb-liquid-grit.webp');
  assert.equal(manifest.coreTexture.sharedAcrossRanksAndTypes, true);
  assert.ok(existsSync(resolve(root, manifest.coreTexture.path)), 'all orb types and ranks share the existing gritty globe texture');
  assert.equal(manifest.ranks.length, 20);
  assert.deepEqual(manifest.ranks.map((entry) => entry.rank), Array.from({ length: 20 }, (_, index) => index + 1));
  assert.equal(new Set(manifest.ranks.map((entry) => entry.id)).size, 20);
  assert.equal(new Set(manifest.ranks.map((entry) => entry.path)).size, 20);
  for (const entry of manifest.ranks) {
    const bytes = readFileSync(resolve(root, entry.path));
    assert.equal(existsSync(resolve(root, entry.path)), true);
    assert.deepEqual([...bytes.subarray(0, 8)], [137,80,78,71,13,10,26,10]);
    assert.equal(bytes.readUInt32BE(16), manifest.frameSize);
    assert.equal(bytes.readUInt32BE(20), manifest.frameSize);
    assert.equal(bytes[25], 6, `${entry.path} must use PNG RGBA color type`);
    assert.equal(entry.alpha, true);
    assert.ok(entry.core.radius < 0.235, 'frame padding keeps the center core at its original rendered diameter');
    assert.equal(entry.sourceRank, manifest.frameSourceOrder[entry.rank - 1]);
  }
  assert.deepEqual(Object.keys(ORB_KIND_BY_TYPE), ['health','mana','rejuvenation','fury']);
  assert.equal(Object.keys(ORB_COLORS).length, 4);
});

test('split-color cores accept reusable palettes and are cached independently from single-color cores', () => {
  const split = ['#ef3028', '#2769ea'];
  const key = orbCoreCacheKey('orb_hp', 4, 48, split);
  assert.notEqual(key, orbCoreCacheKey('orb_hp', 4, 48));
  assert.deepEqual(orbCoreColors('orb_hp', split), split);
  assert.deepEqual(orbCoreColors('orb_hp', '#34c78a'), ['#34c78a','#34c78a']);
  assert.equal(orbCoreCacheKey('orb_hp', 4, 48, split), orbCoreCacheKey('orb_hp', 4, 48, [...split]));
});

test('rank expansion preserves the existing source-specific drop odds', () => {
  assert.deepEqual(ORB_DROP_PROFILE.clutter, { health: 0.08, mana: 0.08, rejuvenation: 0.05, fury: 0.02 });
  assert.deepEqual(ORB_DROP_PROFILE.ordinaryMonster, { health: 0.30, lowHealthBonus: 0.20, mana: 0.12, rejuvenation: 0.05, fury: 0.02, probabilityMultiplier: 'sqrt' });
  assert.equal(ORB_DROP_PROFILE.champion.extraHealth, 0.50);
  assert.equal(ORB_DROP_PROFILE.unique.extraHealth, 0.75);
});
