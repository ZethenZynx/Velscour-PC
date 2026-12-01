import { GAME_BUILD_ID } from './build-version.js';

// Canonical, cacheable artwork shared by Legacy and gameplay interfaces.
// Each family points at the existing award art whose subject matches the mechanic.
// Callers keep their current skill/item/creature art when it is a more precise fit.
const FAMILY_FILES = Object.freeze({
  fire: 'fire', holy: 'celestial_beings', shadow: 'infernal_beings', physical: 'warrior',
  health: 'defender', defense: 'defender', critical: 'cosmic', gold: 'fortune',
  equipment: 'fantasy_metals', gems: 'gemstones', rareGems: 'rare_gemstones',
  sigils: 'relics', treasure: 'fortune', boss: 'fantasy_power', enemies: 'destruction',
  movement: 'speed', duration: 'time', magic: 'scholarly', exploration: 'trees',
  beasts: 'beasts', undead: 'undead', prestige: 'prestige', rewards: 'fortune',
  materials: 'combined_materials',
});
export const LEGACY_CATEGORY_ICON_FAMILY = Object.freeze({
  character: 'prestige', mastery: 'magic', campaign: 'boss', endgame: 'prestige', awards: 'prestige',
  exploration: 'exploration', combat: 'enemies', bestiary: 'beasts', equipment: 'equipment', loot: 'treasure',
  economy: 'gold', shrines: 'holy', affixes: 'defense', survival: 'undead', towns: 'gold', secrets: 'shadow',
});

const KEY_FAMILY = Object.freeze({
  fire: 'fire', holy: 'holy', divine: 'holy', shadow: 'shadow', infernal: 'shadow',
  physical: 'physical', damage: 'physical', might: 'physical',
  health: 'health', vitality: 'health', fortitude: 'defense', armor: 'defense', armour: 'defense',
  resistance: 'defense', resist: 'defense', poison: null, cold: null, lightning: null,
  critical: 'critical', crit: 'critical', gold: 'gold', fortune: 'gold', greed: 'gold',
  equipment: 'equipment', gear: 'equipment', weapon: 'equipment', tier: 'equipment',
  gem: 'gems', sigil: 'sigils', relic: 'sigils', chest: 'treasure', treasure: 'treasure', loot: 'treasure',
  boss: 'boss', guardian: 'boss', enemy: 'enemies', kill: 'enemies', damage: 'enemies',
  speed: 'movement', haste: 'movement', swift: 'movement', movement: 'movement', agility: 'movement',
  time: 'duration', cooldown: 'duration', duration: 'duration', mana: 'magic', spell: 'magic',
  skill: 'magic', intellect: 'magic', explore: 'exploration', tree: 'exploration',
  beast: 'beasts', summon: 'beasts', undead: 'undead', death: 'undead', rank: 'prestige',
  reward: 'rewards', mark: 'rewards', material: 'materials',
});

const SEMANTIC_PATTERNS = Object.freeze([
  [/fire|flame|burn|ember|infernal|hellfire|molten|lava|pyre/i, 'fire'],
  [/holy|divine|radiant|sanctif/i, 'holy'],
  [/shadow|darkness|necrot|unholy|curse|void/i, 'shadow'],
  [/poison|venom|toxin|plague|cold|frost|ice|lightning|thunder|storm|shock/i, null],
  [/critical|crit(?:ical)? strike/i, 'critical'],
  [/health|life|vital|healing|armor|armour|resistance|resist|defen|fortitude|bulwark|\bwards?\b/i, 'defense'],
  [/gold|fortune|greed|bargain|merchant|currency|coin/i, 'gold'],
  [/gem(?:stone)?/i, 'gems'],
  [/sigil|relic|artifact/i, 'sigils'],
  [/equipment|weapon|armor|armour|gear|tier/i, 'equipment'],
  [/chest|treasure|loot|hoard/i, 'treasure'],
  [/boss|guardian|colossus|velscour/i, 'boss'],
  [/enemy|kill|slay|damage dealt|destruction|explosion/i, 'enemies'],
  [/movement|speed|agility|haste|swift|pursuit/i, 'movement'],
  [/cooldown|duration|time|timer/i, 'duration'],
  [/mana|spell|skill|intellect|sorcery|arcane/i, 'magic'],
  [/explor|environment|tree|forest/i, 'exploration'],
  [/beast|summon|companion|creature/i, 'beasts'],
  [/undead|death|grave|survival/i, 'undead'],
  [/prestige|rank|milestone/i, 'prestige'],
  [/mark|payout|bounty/i, 'rewards'],
  [/material|craft|combined/i, 'materials'],
]);

// Curated per-upgrade assignments keep the Marks interface tied to the effect
// a purchase grants. Exact Treasure Imp art and skill icons are preferred in
// the UI when they are a closer match.
export const INFERNAL_MARK_ICON_FAMILY = Object.freeze({
  might: 'physical', haste: 'magic', crit: 'critical', ferocity: 'critical', penetration: 'physical',
  execution: 'enemies', slayer: 'enemies', godslayer: 'boss', overwhelming: 'enemies', expanse: 'magic',
  duration: 'duration', swiftness: 'duration', vitality: 'health', fortitude: 'defense', regeneration: 'health',
  resilience: 'defense', tenacity: 'defense', evasion: 'movement', vampirism: 'health', recovery: 'health',
  bulwark: 'defense', defiance: 'defense', intellect: 'magic', meditation: 'magic', efficiency: 'magic',
  siphon: 'magic', replenishment: 'magic', restoration: 'health', greed: 'gold', abundance: 'treasure',
  gemHunter: 'gems', gemMastery: 'rareGems', sigilHunter: 'sigils', collector: 'equipment',
  treasureHunter: 'treasure', bargaining: 'gold', merchant: 'gold', agility: 'movement', magnetism: 'treasure',
  blessing: 'holy', alchemy: 'magic', pursuit: 'beasts', bounty: 'rewards', riftHunter: 'rewards',
  riftSlayer: 'enemies', breachMastery: 'rewards', heretic: 'shadow', affixMastery: 'defense', unboundSlayer: 'enemies',
});

export function sharedIconAsset(family, rank = 5) {
  const directory = FAMILY_FILES[family];
  if (!directory) return '';
  const tier = Math.max(1, Math.min(9, Math.floor(Number(rank) || 5)));
  return stampedIconAssetURL(`assets/ui/endgame-awards/${directory}/${String(tier).padStart(2, '0')}.webp`);
}

export function stampedIconAssetURL(path) {
  const value = String(path || '');
  if (!value || /^(?:data:|blob:|https?:|\/\/|#)/i.test(value) || /[?&](?:v|build)=/.test(value)) return value;
  const [asset, fragment = ''] = value.split('#', 2);
  const separator = asset.includes('?') ? '&' : '?';
  return `${asset}${separator}v=${encodeURIComponent(GAME_BUILD_ID)}${fragment ? `#${fragment}` : ''}`;
}

export function sharedInfernalMarkIcon(id, rank = 5) {
  const family = INFERNAL_MARK_ICON_FAMILY[id];
  return family ? sharedIconAsset(family, rank) : '';
}

export function sharedIconFamilyForKey(value) {
  const key = String(value || '').toLowerCase().replace(/[^a-z]/g, '');
  for (const [token, family] of Object.entries(KEY_FAMILY)) if (key.includes(token)) return family;
  return null;
}

export function sharedIconAssetForText(value, rank = 5) {
  const text = String(value || '');
  const matches = SEMANTIC_PATTERNS.filter(([pattern]) => pattern.test(text)).map(([, family]) => family);
  if (matches.includes(null)) return '';
  const families = [...new Set(matches.filter(Boolean))];
  return families.length === 1 ? sharedIconAsset(families[0], rank) : '';
}

export function sharedLegacyIconAsset(entry) {
  const stat = String(entry?.requirement?.stat || '');
  const text = `${entry?.name || ''} ${entry?.description || ''} ${stat}`;
  const id = String(entry?.id || '');
  let family = '';
  const damageElement = stat.match(/(?:^|\.)damage\.([a-z]+)(?:\.|$)/i)?.[1]?.toLowerCase();
  const damageFamily = { fire: 'fire', holy: 'holy', shadow: 'shadow', phys: 'physical', physical: 'physical' }[damageElement];
  if (damageElement && !damageFamily) return '';
  if (damageFamily) family = damageFamily;
  else family = sharedIconFamilyForKey(`${id} ${text}`) || '';
  if (!family) family = LEGACY_CATEGORY_ICON_FAMILY[entry?.category] || '';
  if (!family) return '';
  const points = Number(entry?.points) || 5;
  const rank = points >= 250 ? 9 : points >= 100 ? 8 : points >= 50 ? 6 : points >= 25 ? 4 : points >= 10 ? 2 : 1;
  return sharedIconAsset(family, rank);
}

export const SHARED_ICON_FAMILIES = Object.freeze(Object.keys(FAMILY_FILES));
