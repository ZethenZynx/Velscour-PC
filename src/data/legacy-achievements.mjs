import { CLASSES } from './classes.js';
import { SKILLS, MAX_SKILL_LEVEL } from './skills.js';
import { BESTIARY, MIMIC_ART } from './bestiary.js';
import { ARCH } from './enemies.js';
import { BIOMES, CASTLE_VELSCOUR_ENDGAME_BIOMES, CASTLE_KEEP_ENDGAME_BIOMES } from './biomes.js';
import { AWARD_REGISTRY, AWARD_FAMILIES } from './endgame-awards.js';
import { TREASURE_IMPS } from './treasureimps.js';
import { EQUIPMENT_TIERS } from './items.js';
import { POTION_KINDS, POTION_TITLES } from './potions.mjs';
import { DUNGEON_AFFIXES } from './dungeonaffixes.js';
import { HERESIES } from './heresies.js';
import { DUNGEON_EVENTS } from './dungeon-events.js';
import { COVENANTS } from './relics.js';
import { LEGACY_CATEGORY_ICON_FAMILY, sharedIconAsset } from './shared-icon-library.mjs';

export const LEGACY_CATEGORIES = Object.freeze([
  ['character', 'Character Progression'], ['mastery', 'Class Mastery'], ['campaign', 'Campaign'],
  ['endgame', 'Infinite Endgame'], ['awards', 'Dungeon Awards'], ['exploration', 'Exploration'],
  ['combat', 'Combat'], ['bestiary', 'Bestiary'], ['equipment', 'Equipment'], ['loot', 'Loot and Treasure'],
  ['economy', 'Wealth and Economy'], ['shrines', 'Shrines, Altars and Events'], ['affixes', 'Affixes and Difficulty'],
  ['survival', 'Survival and Death'], ['towns', 'Towns and Miscellaneous'], ['secrets', 'Secret Legacy'],
].map(([id, name]) => Object.freeze({ id, name, icon:sharedIconAsset(LEGACY_CATEGORY_ICON_FAMILY[id]||'prestige', 5) })));

const categories = new Set(LEGACY_CATEGORIES.map((entry) => entry.id));
const definitions = [];
const add = (id, category, name, description, points, stat, target = 1, extra = {}) => {
  if (!categories.has(category)) throw new Error(`Unknown Legacy category: ${category}`);
  definitions.push(Object.freeze({ id, category, name, description, points, requirement: Object.freeze({ stat, target }), ...extra }));
};
const counterChain = (prefix, category, title, description, milestones, icon = 'assets/ui/menu_legacy.webp') => {
  for (const [target, points] of milestones) add(`${prefix}.${target}`, category, title(target), description(target), points, prefix, target, { icon });
};
const milestones = (values, points = [5, 10, 25, 50, 100, 250]) => values.map((n, i) => [n, points[Math.min(i, points.length - 1)]]);
const classLabel = (id) => CLASSES[id]?.name || id;
const levelMilestones = [[5,5],[10,10],[20,10],[30,25],[40,25],[50,50],[60,50],[70,50],[80,100],[90,100],[100,100]];
const endgameDepths = [110,125,150,175,200,250,300,400,500,750,1000];
const finals = [[25,'Ossuarch, the Bone Colossus'],[50,'Pharaoh Sekhmun'],[75,'Hollowmere'],[100,'Velscour']];
const classIcon = (id) => `assets/sprites/classes/${id}.webp`;

// Global character milestones, independent of which class first reached them.
counterChain('character.level', 'character', (n) => `A Life Forged at ${n}`, (n) => `Reach character level ${n} with any class.`, levelMilestones, classIcon('paladin'));
add('character.first-skill','character','A First Discipline','Invest a point in a Mastery skill.',5,'character.skills.invested',1,{icon:'assets/ui/menu_mastery.webp'});
for (const [n,p] of [[10,10],[25,25],[50,50],[100,100]]) add(`character.skill-points.${n}`,'character',`The Hand That Shapes ${n}`,`Invest ${n} skill point${n===1?'':'s'} across your characters.`,p,'character.skills.invested',n,{icon:'assets/ui/menu_mastery.webp'});
for (const [n,p] of [[1,5],[5,10],[10,25],[20,50]]) add(`character.aptitude.${n}`,'character',`The Chosen Branch ${n}`,`Spend ${n} Aptitude point${n===1?'':'s'} on one character.`,p,'character.aptitude.max',n,{icon:'assets/ui/menu_aptitude.webp'});

// Each real registered skill has a stable lifetime mastery entry. A respec never removes an earned entry.
for (const skill of Object.values(SKILLS)) {
  if (!skill?.id || !CLASSES[skill.classId]) continue;
  const id = `skill.${skill.id}.mastered`;
  add(id,'mastery',`${skill.name} Mastered`,`Reach rank ${MAX_SKILL_LEVEL} in ${skill.name} as a ${classLabel(skill.classId)}.`,10,`skill.mastered.${skill.id}`,1,{classId:skill.classId,skillId:skill.id,icon:classIcon(skill.classId)});
}

// Class chains are derived from the authoritative class registry and stable class IDs.
for (const [classId, cls] of Object.entries(CLASSES)) {
  const label = cls.name;
  const levelStat = `class.${classId}.level`;
  for (const [target, points] of levelMilestones) add(`class.${classId}.level.${target}`,'mastery',`${label}: Level ${target}`,`Reach level ${target} with a ${label}.`,points,levelStat,target,{classId,icon:classIcon(classId)});
  for (let act=1;act<=4;act++) add(`class.${classId}.act.${act}`,'mastery',`${label}: Act ${act} Complete`,`Complete Act ${act} as a ${label}.`,25,`class.${classId}.act.${act}`,1,{classId,icon:classIcon(classId)});
  for (const [depth,boss] of finals) add(`class.${classId}.finale.${depth}`,'mastery',`${label}: ${boss}`,`Defeat ${boss} through legitimate campaign progression as a ${label}.`,50,`class.${classId}.finale.${depth}`,1,{classId,icon:classIcon(classId)});
  add(`class.${classId}.endgame.entered`,'mastery',`${label}: Beyond the Campaign`,`Unlock and enter Infinite Endgame as a ${label}.`,25,`class.${classId}.endgame.entered`,1,{classId,icon:classIcon(classId)});
  add(`class.${classId}.endgame.first-clear`,'mastery',`${label}: First Timed Descent`,`Complete a timed Infinite Endgame dungeon as a ${label}.`,25,`class.${classId}.endgame.timed`,1,{classId,icon:classIcon(classId)});
  for (const depth of endgameDepths) add(`class.${classId}.depth.${depth}`,'mastery',`${label}: Depth ${depth}`,`Legitimately complete Infinite Endgame depth ${depth} as a ${label}.`,depth>=500?100:depth>=200?50:25,`class.${classId}.depth`,depth,{classId,icon:classIcon(classId)});
  for (let greed=0;greed<=5;greed++) add(`class.${classId}.greed.${greed}`,'mastery',`${label}: Greed ${greed}`,`Complete an Infinite Endgame dungeon at Greed ${greed} as a ${label}.`,greed>=4?25:10,`class.${classId}.greed.${greed}`,1,{classId,icon:classIcon(classId)});
  add(`class.${classId}.rank10`,'mastery',`${label}: Perfect Measure`,`Earn Performance Rank 10 in Infinite Endgame as a ${label}.`,50,`class.${classId}.rank10`,1,{classId,icon:classIcon(classId)});
  add(`class.${classId}.rank10-greed5`,'mastery',`${label}: Greed's Pinnacle`,`Earn Performance Rank 10 at Greed 5 as a ${label}.`,100,`class.${classId}.rank10.greed5`,1,{classId,icon:classIcon(classId)});
  add(`class.${classId}.five-mastered`,'mastery',`${label}: Five Disciplines`,`Have five Mastery skills at maximum rank simultaneously on one ${label}.`,50,`class.${classId}.fiveMastered`,1,{classId,icon:classIcon(classId)});
  add(`class.${classId}.campaign-complete`,'mastery',`${label}: The Full Chronicle`,`Complete all 100 campaign depths with one ${label} character.`,100,`class.${classId}.campaignComplete`,1,{classId,icon:classIcon(classId)});
}

// Campaign milestones use recorded clears, never depth entry or password travel.
for (let act=1;act<=4;act++) add(`campaign.act.${act}`,'campaign',`The ${['First','Second','Third','Final'][act-1]} Seal`,`Complete Act ${act} through its legitimate finale encounter.`,25,`campaign.act.${act}`,1,{icon:classIcon('paladin')});
for (const [depth,boss] of finals) add(`campaign.finale.${depth}`,'campaign',`The Fall of ${boss}`,`Defeat ${boss} in the Act ${depth/25} campaign finale.`,25,`campaign.finale.${depth}`,1,{icon:classIcon('paladin')});
for (let depth=1;depth<=100;depth++) add(`campaign.depth.${depth}`,'campaign',`A Page Turned: ${depth}`,`Defeat the legitimate guardian at campaign Depth ${depth}.`,5,`campaign.depth.${depth}`,1,{depth,icon:classIcon('paladin')});
add('campaign.depths.all','campaign','A Hundred Chapters','Complete all 100 campaign depths through legitimate progression.',100,'campaign.depths.completed',100,{icon:classIcon('paladin')});
const classCount = Object.keys(CLASSES).length;
for (const [target,points] of milestones([...new Set([2,5,10,classCount].filter((n)=>n<=classCount))],[25,50,100,250])) add(`campaign.classes.${target}`,'campaign',`Many Roads, ${target} Classes`,`Complete the full campaign with ${target} distinct classes.`,points,'campaign.classes.completed',target,{icon:classIcon('paladin')});
for (const [level,targets] of [[50,[2,5,10]],[100,[2,5,10]]]) for (const target of targets.filter((n)=>n<=classCount)) add(`classes.level${level}.${target}`,'mastery',`A Company of ${level}s: ${target}`,`Reach level ${level} with ${target} distinct classes.`,target===10?100:target===5?50:25,`classes.level${level}`,target,{icon:classIcon('paladin')});
for (const level of [25,50,75,100]) add(`classes.level${level}.all`,'mastery',`Every Path: Level ${level}`,`Reach level ${level} with every registered class.`,level===100?250:level>=75?100:50,`classes.level${level}`,classCount,{icon:classIcon('paladin')});
for (let act=1;act<=4;act++) for (const target of [2,5,10,classCount].filter((n)=>n<=classCount)) add(`campaign.act.${act}.classes.${target}`,'campaign',`Act ${act}: ${target} Paths`,`Complete Act ${act} with ${target} distinct classes.`,target===classCount?100:target>=5?50:25,`campaign.act.${act}.classes`,target,{icon:classIcon('paladin')});
for (const [stat,label] of [['classes.endgame.entered','enter Infinite Endgame'],['classes.endgame.timed','complete a timed Infinite Endgame dungeon'],['classes.rank10','earn Rank 10 in Infinite Endgame']]) for (const target of [2,5,10,classCount].filter((n)=>n<=classCount)) add(`classes.${stat}.${target}`,'mastery',`A Constellation of ${target}`,`${label} with ${target} distinct classes.`,target===classCount?250:target>=5?100:50,stat,target,{icon:classIcon('paladin')});
add('combat.first-kill','combat','The First Fallen','Defeat a hostile creature.',5,'combat.kills',1,{icon:'assets/ui/endgame-awards/destruction/01.webp'});
for (const [count,points,title] of [[1,10,'A Discipline Awakened'],[3,25,'Threefold Mastery'],[5,50,'Fivefold Mastery']]) add(`mastery.skills.simultaneous.${count}`,'mastery',title,`Have ${count} Mastery skill${count===1?'':'s'} at maximum rank simultaneously on one character.`,points,'mastery.skills.simultaneous',count,{icon:'assets/ui/menu_mastery.webp'});

// Infinite Endgame and its actual performance result model.
for (const [target,points] of milestones([1,10,25,50,100,250,500,1000,2500,5000],[5,10,25,50,100,100,250,250,250,250])) add(`endgame.clears.${target}`,'endgame',`Into the Endless: ${target}`,`Complete ${target} Infinite Endgame dungeons.`,points,'endgame.clears',target,{icon:'assets/ui/endgame-awards/fantasy_power/01.webp'});
for (const [target,points] of endgameDepths.map((depth,index)=>[depth,[25,25,25,25,50,50,50,100,100,250,250][index]])) add(`endgame.depth.${target}`,'endgame',`Deeper Still: ${target}`,`Legitimately complete Infinite Endgame depth ${target}.`,points,`endgame.depth`,target,{icon:'assets/ui/endgame-awards/trees/01.webp'});
for (const depth of endgameDepths) add(`endgame.reach.${depth}`,'endgame',`The Threshold at ${depth}`,`Enter Infinite Endgame depth ${depth} through legitimately unlocked progression.`,depth>=500?50:25,'endgame.reachedDepth',depth,{depth,icon:'assets/ui/endgame-awards/trees/01.webp'});
for (const target of [1,10,50,100]) add(`endgame.unbound.clears.${target}`,'endgame',`Phobos Expedition: ${target}`,`Complete ${target} Phobos Expeditions.`,target>=100?100:target>=50?50:target>=10?25:10,'unbound.clears',target,{icon:'assets/ui/endgame-awards/trees/09.webp'});
for (const target of [1,10,25,50]) add(`phobos.expeditions.${target}`,'endgame',`The City Endures: ${target}`,`Enter ${target} Phobos Expeditions.`,target>=50?50:target>=25?25:target>=10?10:5,'phobos.expeditions.entered',target,{icon:'assets/tiles/phobos/phobos.webp'});
for (const [target,points] of [[1,10],[10,25],[50,50]]) add(`phobos.expeditions.completed.${target}`,'endgame',`A City Overcome: ${target}`,`Complete ${target} Phobos Expeditions.`,points,'phobos.expeditions.completed',target,{icon:'assets/tiles/phobos/phobos.webp'});
for (const [key, title, describe, targets, points] of [
  ['keysSpent','Keys Into the Deep',(n)=>`Spend ${n} Abyssal Keys on Phobos Expeditions.`,[5,25,100],[10,25,50]],
  ['fiveKeyRuns','All In',(n)=>`Complete ${n} five-key Phobos Expedition${n===1?'':'s'}.`,[1,10,25],[10,25,50]],
  ['chests','Treasures of the City',(n)=>`Open ${n} chests in Phobos.`,[25,100,250],[10,25,50]],
  ['imps','Imp Pursuit',(n)=>`Defeat ${n} Treasure Imp${n===1?'':'s'} in Phobos.`,[1,10,25],[10,25,50]],
  ['gilded','Gilded Hunt',(n)=>`Defeat ${n} gilded creature${n===1?'':'s'} in Phobos.`,[1,10,50],[10,25,50]],
  ['enemies','Street by Street',(n)=>`Defeat ${n} enemies in Phobos.`,[100,1000,5000],[10,25,50]],
  ['gold','A City of Gold',(n)=>`Collect ${n} gold in Phobos.`,[10000,100000,1000000],[10,25,50]],
  ['equipment','Spoils of Phobos',(n)=>`Collect ${n} equipment items in Phobos.`,[10,100,500],[10,25,50]],
  ['gems','Shards Beneath the Streets',(n)=>`Collect ${n} gems in Phobos.`,[10,100,500],[10,25,50]],
  ['sigils','Stones of the Old City',(n)=>`Collect ${n} Sigil Stones in Phobos.`,[1,10,50],[10,25,50]],
  ['tiles','Every Hidden Quarter',(n)=>`Explore ${n} distinct tiles in Phobos Expeditions.`,[1000,5000,15000],[10,25,50]],
]) for (let i=0;i<targets.length;i++) add(`phobos.${key}.${targets[i]}`,'endgame',`${title}: ${targets[i]}`,describe(targets[i]),points[i],`phobos.${key}`,targets[i],{icon:'assets/tiles/phobos/phobos.webp'});
add('phobos.expedition.full-clear','endgame','The City Revealed','Explore at least 90% of walkable Phobos tiles, defeat every remaining hostile, open every chest and defeat all three Treasure Imps in one completed expedition.',50,'phobos.fullClear',1,{icon:'assets/tiles/phobos/phobos.webp'});
for (let greed=0;greed<=5;greed++) {
  add(`endgame.greed.${greed}`,'endgame',`A Measured Appetite: Greed ${greed}`,`Complete an Infinite Endgame dungeon at Greed ${greed}.`,greed===5?25:10,`endgame.greed.${greed}`,1,{icon:'assets/ui/endgame-awards/fortune/01.webp'});
  add(`endgame.greed.${greed}.rank10`,'endgame',`Unbroken at Greed ${greed}`,`Earn Rank 10 at Greed ${greed}.`,greed===5?100:25,`endgame.rank10.greed.${greed}`,1,{icon:'assets/ui/endgame-awards/combined_materials/09.webp'});
}
for (let rank=1;rank<=10;rank++) add(`endgame.rank.${rank}`,'endgame',`A Measure of Resolve: Rank ${rank}`,`Earn Performance Rank ${rank} or higher in a completed Infinite Endgame dungeon.`,rank===10?50:rank>=7?25:rank>=4?10:5,`endgame.bestRank`,rank,{icon:'assets/ui/endgame-awards/combined_materials/09.webp'});
for (const [target,points] of milestones([1,10,50,100,500],[10,25,50,100,250])) add(`endgame.rank10.${target}`,'endgame',`A Perfect Measure: ${target}`,`Earn Performance Rank 10 ${target} time${target===1?'':'s'}.`,points,'endgame.rank10.count',target,{icon:'assets/ui/endgame-awards/combined_materials/09.webp'});
for (const [target,points] of [[5,50],[10,100]]) add(`endgame.rank10.streak.${target}`,'endgame',`The Unbroken Chain: ${target}`,`Earn Rank 10 in ${target} consecutive completed runs.`,points,'endgame.rank10.streak',target,{icon:'assets/ui/endgame-awards/defender/09.webp'});
add('endgame.expired.clear','endgame','The Clock Is Silent','Finish a dungeon after its timer expires.',10,'endgame.expiredClears',1,{icon:'assets/ui/endgame-awards/time/01.webp'});
add('endgame.chest.open','endgame','Claim the Sealed Hoard','Open an Infinite Endgame Completion Chest.',10,'endgame.chestsOpened',1,{icon:'assets/ui/endgame-awards/relics/01.webp'});
add('endgame.chest.ten','endgame','A Crown of Plenty','Open a Completion Chest containing ten bonus items.',50,'endgame.tenItemChests',1,{icon:'assets/ui/endgame-awards/fortune/09.webp'});
add('endgame.chest.current-tier','endgame','The Edge of the Possible','Find current-tier equipment in a Completion Chest.',50,'endgame.currentTierChestGear',1,{icon:'assets/ui/endgame-awards/fantasy_metals/09.webp'});

// Award registry entries are collection records; repeat grants update counts but never point totals.
for (const award of AWARD_REGISTRY) {
  const family = AWARD_FAMILIES.find((row) => row.ranks.some((rank) => rank.id === award.id));
  const secret = award.id.startsWith('secret.');
  const rank = Number(award.rank) || 1;
  const points = secret ? 25 : rank>=9 ? 25 : rank>=6 ? 10 : 5;
  add(`award.${award.id}`,'awards',award.name,`Earn the ${award.name} Dungeon Award.`,points,`award.${award.id}.earned`,1,{hidden:secret,awardId:award.id,awardFamily:family?.id||'secrets',icon:award.asset});
}

// Exploration uses stable registered environment identifiers, never random generation seeds.
const environments = new Map();
for (const biome of [...BIOMES,...CASTLE_VELSCOUR_ENDGAME_BIOMES,...CASTLE_KEEP_ENDGAME_BIOMES]) {
  if (!biome?.id || biome.disabled || biome.selectionOnly || biome.id.includes('selection')) continue;
  environments.set(biome.id,biome);
}
for (const [id,biome] of environments) {
  const campaign = !biome.beta && !biome.disabled;
  add(`explore.discover.${id}`,'exploration',`Cartographer: ${biome.name}`,`Enter and discover ${biome.name} in an eligible game mode.`,5,`exploration.discovered.${id}`,1,{environmentId:id,icon:'assets/ui/endgame-awards/trees/01.webp'});
  if (!CASTLE_VELSCOUR_ENDGAME_BIOMES.some((floor)=>floor.id===id)) add(`explore.complete.${id}`,'exploration',`Conqueror: ${biome.name}`,`Complete a legitimate ${biome.name} encounter.`,10,`exploration.completed.${id}`,1,{environmentId:id,icon:'assets/ui/endgame-awards/trees/05.webp'});
}
for (const biome of CASTLE_VELSCOUR_ENDGAME_BIOMES) {
  add(`castle.velscour.floor.${biome.castleFloorSelection}`,'exploration',`The ${biome.castleFloorSelection}th Stair`,`Complete Castle Velscour Floor ${biome.castleFloorSelection} as an independent Infinite Endgame destination.`,biome.castleFloorSelection===100?100:10,`exploration.completed.${biome.id}`,1,{environmentId:biome.id,icon:'assets/ui/endgame-awards/fantasy_metals/05.webp'});
}
for (const [target,points] of [[10,10],[25,25],[50,50],[75,100],[100,100]]) add(`explore.discoveries.${target}`,'exploration',`A Wider Map: ${target}`,`Discover ${target} distinct eligible environments.`,points,'exploration.discoveries',target,{icon:'assets/ui/endgame-awards/trees/09.webp'});
add('explore.all-environments','exploration','Every Road Remembered','Discover every currently eligible registered environment.',100,'exploration.discoveries',environments.size,{icon:'assets/ui/endgame-awards/trees/09.webp'});

// Combat progression chains and per-creature collections are based on supported gameplay registries.
for (const [target,points] of milestones([100,1000,10000,100000,500000,1000000])) add(`combat.kills.${target}`,'combat',`The Fallen: ${target.toLocaleString()}`,`Defeat ${target.toLocaleString()} hostile creatures.`,points,'combat.kills',target,{icon:'assets/ui/endgame-awards/destruction/01.webp'});
for (const [kind,targets] of [['champions',[10,100,1000,10000]],['uniques',[10,100,1000,10000]],['bosses',[1,10,100,500,1000]],['nemeses',[1,10,50,100,500]]]) {
  for (const [target,points] of milestones(targets,[10,25,50,100,250])) add(`combat.${kind}.${target}`,'combat',`${kind[0].toUpperCase()+kind.slice(1)} Hunted: ${target.toLocaleString()}`,`Defeat ${target.toLocaleString()} ${kind}.`,points,`combat.${kind}`,target,{icon:'assets/ui/endgame-awards/hunter/01.webp'});
}
for (const [target,points] of milestones([10,100,1000,10000,100000],[5,10,25,50,100])) add(`combat.critical.${target}`,'combat',`A Keen Eye: ${target.toLocaleString()}`,`Land ${target.toLocaleString()} critical hits.`,points,'combat.criticalHits',target,{icon:'assets/ui/endgame-awards/assassin/01.webp'});
for (const [target,points] of milestones([100,1000,10000,100000],[5,10,25,50])) add(`combat.stuns.${target}`,'combat',`A Moment's Ruin: ${target.toLocaleString()}`,`Stun ${target.toLocaleString()} enemies through legitimate player effects.`,points,'combat.stuns',target,{icon:'assets/ui/endgame-awards/scholarly/01.webp'});
for (const [element,label] of [['phys','Physical'],['fire','Fire'],['cold','Cold'],['light','Lightning'],['poison','Poison'],['acid','Acid'],['shadow','Shadow'],['arcane','Arcane'],['astral','Astral'],['blood','Blood'],['crystal','Crystal'],['holy','Holy'],['sonic','Sonic']]) {
  for (const [target,points] of [[10000,10],[100000,25],[1000000,50]]) add(`combat.damage.${element}.${target}`,'combat',`${label}: ${target.toLocaleString()}`,`Deal ${target.toLocaleString()} actual ${label} damage through player-controlled attacks and summons.`,points,`combat.damage.${element}`,target,{damageType:element,icon:'assets/ui/endgame-awards/destruction/01.webp'});
}

// The Bestiary is driven by actual art/creature identifiers. Each distinct registered look is an eligible record;
// arbitrary procedural affix rolls and repeated spawns share the same ID.
const creatureRows = new Map();
for (const art of BESTIARY) if (art?.id && art.arch && ARCH[art.arch] && !art.chestOnly && !art.air && !art.breach && !art.disabled) creatureRows.set(art.id,art);
creatureRows.set(MIMIC_ART.id,MIMIC_ART);
for (const imp of TREASURE_IMPS) creatureRows.set(`treasure_imp_${imp.id}`,{id:`treasure_imp_${imp.id}`,name:imp.name,arch:'treasure_imp',treasureImp:true});
for (const [target,points] of [[1,5],[10,10],[25,25],[50,50],[100,100],[250,250]]) add(`bestiary.discoveries.${target}`,'bestiary',`A Growing Bestiary: ${target}`,`Discover ${target} different hostile creatures by defeating them.`,points,'bestiary.discoveredCount',target,{icon:'assets/ui/endgame-awards/beasts/01.webp'});
for (const [target,points] of [[1,10],[10,25],[25,50],[50,100],[100,250]]) add(`bestiary.mastered.${target}`,'bestiary',`Names in the Bestiary: ${target}`,`Reach Mastery with ${target} different eligible creatures.`,points,'bestiary.masteredCount',target,{icon:'assets/ui/endgame-awards/beasts/09.webp'});

// Each registered creature appearance is a one-time discovery collection entry.
// Mastery is tracked by stable creature family so skin/rank variants do not
// multiply the lifetime point budget or demand implausible per-skin kill counts.
for (const creature of creatureRows.values()) {
  add(`bestiary.${creature.id}.discovered`,'bestiary',`${creature.name}: Recorded`,`Discover ${creature.name} by defeating it once.`,5,`bestiary.discovered.${creature.id}`,1,{creatureId:creature.id,artId:creature.id,hidden:true,iconKind:'creature'});
}
const creatureFamilies = [...new Set([...creatureRows.values()].map((creature)=>creature.arch).filter(Boolean))];
for (const arch of creatureFamilies) {
  const label=arch.replaceAll('_',' ').replace(/\b\w/g,(letter)=>letter.toUpperCase());
  for (const [target,points,rank] of [[25,10,'Familiar'],[100,25,'Experienced'],[500,50,'Master']]) {
    add(`bestiary.family.${arch}.${rank.toLowerCase()}`,'bestiary',`${label}: ${rank}`,`Defeat ${target} ${label} creatures across their registered appearances.`,points,`bestiary.familyKills.${arch}`,target,{creatureArch:arch,icon:'assets/ui/endgame-awards/beasts/09.webp'});
  }
}

// Tier progression is the sole authoritative equipment classification.
for (const tier of EQUIPMENT_TIERS) {
  const n = tier.id + 1;
  add(`equipment.tier.${n}.obtained`,'equipment',`First of Tier ${n}`,`Acquire an eligible Tier ${n} equipment item as new loot.`,n>=15?25:10,`equipment.tier.${n}.obtained`,1,{tier:n,icon:`assets/ui/endgame-awards/fantasy_metals/${String(Math.min(9,Math.max(1,Math.ceil(n/20*9)))).padStart(2,'0')}.webp`});
  add(`equipment.tier.${n}.equipped`,'equipment',`Worn: Tier ${n}`,`Equip a Tier ${n} item in a compatible slot.`,n>=15?25:10,`equipment.tier.${n}.equipped`,1,{tier:n,icon:`assets/ui/endgame-awards/traditional_metals/${String(Math.min(9,Math.max(1,Math.ceil(n/20*9)))).padStart(2,'0')}.webp`});
  add(`equipment.loadout.${n}`,'equipment',`A Ward of Tier ${n}`,`Equip Tier ${n} or higher in every available equipment slot, respecting class weapon configuration.`,n>=10?50:25,`equipment.loadout.${n}`,1,{tier:n,icon:`assets/ui/endgame-awards/defender/${String(Math.min(9,Math.max(1,Math.ceil(n/20*9)))).padStart(2,'0')}.webp`});
}
for (const covenant of COVENANTS) add(`equipment.covenant.${covenant.id}`,'equipment',`${covenant.name}: Complete`,`Wear all five pieces of the ${covenant.name} Covenant at once.`,25,`equipment.covenant.${covenant.id}`,1,{covenantId:covenant.id,icon:'assets/ui/endgame-awards/relics/09.webp'});
for (const [target,points] of milestones([100,1000,10000,100000],[10,25,50,100])) add(`loot.equipment.${target}`,'loot',`A Growing Arsenal: ${target.toLocaleString()}`,`Collect ${target.toLocaleString()} distinct eligible equipment drops.`,points,'loot.equipmentCollected',target,{icon:'assets/ui/endgame-awards/relics/01.webp'});
for (const [target,points] of milestones([10,100,1000,10000],[10,25,50,100])) add(`loot.chests.${target}`,'loot',`The Last Lock: ${target.toLocaleString()}`,`Open ${target.toLocaleString()} eligible treasure chests.`,points,'loot.chestsOpened',target,{icon:'assets/ui/endgame-awards/fortune/01.webp'});
for (const imp of TREASURE_IMPS) add(`loot.imp.${imp.id}`,'loot',`A Scarce Purse: ${imp.name}`,`Defeat a ${imp.name} variant at least once.`,imp.rarity==='extremely rare'?50:10,`loot.imp.${imp.id}`,1,{hidden:imp.rarity==='extremely rare',creatureId:`treasure_imp_${imp.id}`,iconKind:'creature'});
for (const [target,points] of milestones([1,10,50,100,500],[10,25,50,100,250])) add(`loot.imps.${target}`,'loot',`Little Hoards: ${target}`,`Defeat ${target} Treasure Imps.`,points,'loot.imps',target,{icon:'assets/ui/endgame-awards/fortune/03.webp'});
for (const [orbType, title] of [['health','Health'],['mana','Mana'],['rejuvenation','Rejuvenation'],['fury','Fury']]) {
  counterChain(`loot.orbs.${orbType}`, 'loot', (n) => `${title} Orb Gatherer: ${n.toLocaleString()}`, (n) => `Collect ${n.toLocaleString()} ${title.toLowerCase()} Orbs.`, milestones([1,10,50,250,1000],[5,10,25,50,100]));
  for (const [rank, points] of [[5,5],[10,10],[15,25],[20,50]]) add(`loot.orbs.${orbType}.rank.${rank}`, 'loot', `${title} Orb of Rank ${rank}`, `Collect a Rank ${rank} ${title.toLowerCase()} Orb.`, points, `loot.orbs.${orbType}.bestRank`, rank, { orbType, orbRank: rank });
}

for (const [target,points] of milestones([1000,10000,100000,1000000,10000000,100000000,1000000000],[5,10,25,50,100,100,250])) add(`economy.gold-earned.${target}`,'economy',`A Weight of Coin: ${target.toLocaleString()}`,`Earn ${target.toLocaleString()} gold from legitimate sources over time.`,points,'economy.goldEarned',target,{icon:'assets/ui/endgame-awards/fortune/01.webp'});
for (const [target,points] of milestones([1,10,100,1000,10000],[5,10,25,50,100])) add(`survival.deaths.${target}`,'survival',`Still Standing: ${target} Death${target===1?'':'s'}`,`Record ${target} character death${target===1?'':'s'}.`,points,'survival.deaths',target,{icon:'assets/ui/menu_velscour.webp'});
for (const type of POTION_KINDS) {
  const title = POTION_TITLES[type];
  const potionIcon = (rank) => `assets/ui/potions/${type}/rank-${String(rank).padStart(2, '0')}.png`;
  add(`survival.potion.${type}`, 'survival', `The Draught: ${title}`, `Successfully consume ${title} at least once.`, 10, `survival.potion.${type}`, 1, { potionId: type, icon: potionIcon(1) });
  for (const [rank, points] of [[5, 5], [10, 10], [15, 25], [20, 50]]) {
    add(`survival.potion.rank.${type}.${rank}`, 'survival', `Master of the ${title}: Rank ${rank}`, `Consume a Rank ${rank} ${title}.`, points, `survival.potion.bestRank.${type}`, rank, { potionId: type, potionRank: rank, icon: potionIcon(rank) });
  }
}

// Actual reusable world-object effects and active dungeon modifiers.
for (const [id,name] of [['might','Shrine of Might'],['fortitude','Shrine of Fortitude'],['swiftness','Shrine of Swiftness'],['sorcery','Shrine of Sorcery'],['fortune','Shrine of Fortune'],['precision','Shrine of Precision'],['phoenix','Shrine of the Phoenix'],['echoes','Shrine of Echoes'],['colossus','Shrine of the Colossus'],['elements','Shrine of the Elements']]) add(`shrine.${id}`,'shrines',name,`Activate ${name} through its normal interaction.`,10,`shrines.${id}`,1,{shrineId:id,icon:'assets/ui/endgame-awards/beasts/01.webp'});
for (const [id,name] of [['blood','Altar of Blood'],['greed','Altar of Greed'],['torment','Altar of Torment'],['shadows','Altar of Shadows'],['chaos','Altar of Chaos'],['damned','Altar of the Damned'],['decay','Altar of Decay'],['corruption','Altar of Corruption']]) add(`altar.${id}`,'shrines',name,`Activate ${name} through its normal interaction.`,10,`altars.${id}`,1,{altarId:id,icon:'assets/ui/endgame-awards/relics/01.webp'});
for (const [target,points] of milestones([1,10,50,100,500],[5,10,25,50,100])) add(`shrines.activated.${target}`,'shrines',`A Measured Blessing: ${target}`,`Activate ${target} shrines or altars.`,points,'shrines.totalActivated',target,{icon:'assets/ui/endgame-awards/beasts/01.webp'});
for (const [target,points] of milestones([1,10,50,100],[5,10,25,50])) add(`events.completed.${target}`,'shrines',`When the World Stirs: ${target}`,`Complete ${target} supported in-world events.`,points,'events.completed',target,{icon:'assets/ui/endgame-awards/trees/01.webp'});
for (const affix of DUNGEON_AFFIXES.filter((entry)=>entry?.implemented&&entry.id&&entry.name)) add(`affix.${affix.id}.clear`,'affixes',`Against ${affix.name}`,`Complete an eligible dungeon while ${affix.name} is active.`,affix.category==='Boss Modifiers'?25:10,`affixes.cleared.${affix.id}`,1,{affixId:affix.id,icon:'assets/ui/endgame-awards/combined_materials/01.webp'});
for (const heresy of HERESIES.filter((entry)=>entry?.id&&entry.name)) add(`heresy.${heresy.id}.clear`,'affixes',`The ${heresy.name} Endured`,`Complete an eligible dungeon while ${heresy.name} is active.`,heresy.rank>=4?25:10,`heresies.cleared.${heresy.id}`,1,{heresyId:heresy.id,icon:'assets/ui/endgame-awards/defender/01.webp'});
for (const [target,points] of milestones([1,10,25,50,100],[5,10,25,50,100])) add(`affixes.clears.${target}`,'affixes',`Marked Ground: ${target}`,`Complete ${target} eligible dungeons with at least one active dungeon affix or Heresy.`,points,'affixes.clearedRuns',target,{icon:'assets/ui/endgame-awards/combined_materials/01.webp'});
for (const [townId,name] of [['town','Herrington Hollow'],['act2_town','Sunscorch Oasis'],['act3_town','Bellmourn'],['tessariel_keep','Tessariel\'s Keep']]) add(`town.${townId}`,'towns',`A Hearth Remembered: ${name}`,`Visit ${name} through normal game progression.`,10,`towns.${townId}`,1,{townId,icon:'assets/ui/menu_character.webp'});
for (const [target,points] of milestones([1,10,100,1000],[5,10,25,50])) add(`towns.npc.${target}`,'towns',`Known Faces: ${target}`,`Interact with ${target} town NPCs or merchants.`,points,'towns.interactions',target,{icon:'assets/ui/menu_character.webp'});
for (const event of DUNGEON_EVENTS) add(`event.${event.id}`,'shrines',`When ${event.name} Stirs`,`Complete the ${event.name} encounter through its normal objective.`,event.rarity==='legendary'||event.rarity==='mythic'?25:10,`events.type.${event.id}`,1,{eventId:event.id,subcategory:`Events · ${event.category}`,icon:`assets/ui/endgame-awards/${({treasure:'fortune',monsters:'hunter',environment:'trees',portal:'celestial_beings',supernatural:'undead',world:'relics',legendary:'prestige'})[event.category]||'beasts'}/05.webp`});

// Secret conditions use measurable existing events; titles and requirements remain concealed until earned.
const secretRows = [
  ['mimic_first','A Mouth Full of Gold','Be the first to uncover a Mimic.','secret.mimics.opened',1],
  ['mimic_death','A Chest to Die For','Be killed by a Mimic.','secret.mimicDeaths',1],
  ['near_death_clear','A Thread of Breath','Complete a dungeon while at or below 5% health.','secret.lowHealthDungeonClear',1],
  ['greed5_expired','When the Hourglass Breaks','Finish an expired Greed 5 dungeon.','secret.expiredGreed5',1],
  ['imp_escape','Empty-Handed','Allow a Treasure Imp to escape.','secret.impEscapes',1],
  ['first_completion_chest','The Latch Gives','Open a Completion Chest for the first time.','secret.completionChests',1],
  ['perfect_clear','Not a Drop Spilled','Complete a dungeon without taking damage.','secret.noHitClears',1],
  ['depth_1000','The Thousandth Descent','Complete Infinite Endgame depth 1,000.','secret.depth1000',1],
  ['all_greed','The Appetite Is Sated','Complete a timed dungeon at every Greed level.','secret.greedLevelsCompleted',6],
];
const secretNames = [
  ['ashen_crown','Crown of Cinders','Defeat a boss while your health is below one tenth.','secret.bossesLowHealth',1],
  ['last_breath','Last Breath, First Victory','Complete a timed dungeon with less than three seconds remaining.','secret.lastSecondClears',1],
  ['unbound_return','The Road Beyond','Enter a Phobos Expedition after a legitimate campaign clear.','secret.unboundEntered',1],
  ['treasure_imp_all','A Curious Menagerie','Defeat every supported Treasure Imp variant.','secret.allImps',1],
  ['all_awards','A Hall of Relics','Discover every supported Dungeon Award.','secret.allAwards',1],
  ['all_bestiary','The Last Name','Discover every eligible Bestiary creature.','secret.allCreatures',1],
  ['greed_five_clear','A Full Hand','Complete ten Greed 5 dungeons.','endgame.greed.5.count',10],
  ['repeat_depth','The Same Stairs','Complete the same depth on three separate runs.','secret.repeatedDepthClears',3],
  ['ten_consecutive','The Long Vigil','Clear ten consecutive timed dungeons.','endgame.timedStreak',10],
  ['25_consecutive','The Iron Vigil','Clear twenty-five consecutive timed dungeons.','endgame.timedStreak',25],
  ['all_towns','Four Hearths','Visit all four campaign towns.','towns.uniqueVisited',4],
  ['five_affixes','No Mercy in the Stone','Complete a dungeon with five active affixes.','affixes.fiveCompleted',1],
  ['all_castle_floors','A Hundred Rooms of Dread','Complete every Castle Velscour floor.','castle.velscour.floors',100],
  ['castle_keep_all',"The Keep's Last Secret",'Complete every Castle Keep variant.','castle.keep.variants',CASTLE_KEEP_ENDGAME_BIOMES.length],
  ['first_boss','A Name Remembered','Defeat a campaign boss through the encounter.','campaign.bosses',1],
  ['all_greed5','The Crown of Appetite','Complete one hundred Greed 5 dungeons.','endgame.greed.5.count',100],
  ['complete_all_acts','The Whole Chronicle','Complete all four campaign Acts.','campaign.acts.completed',4],
  ['all_phobos','The City and Its Shards','Complete all supported campaign Phobos themes.','campaign.phobosVariants',4],
  ['death_taunts_50','Words at the Threshold','Discover fifty unique death taunts.','deathTaunts.unique',50],
  ['all_taunts','The Last Word','Discover every legitimately available death taunt.','deathTaunts.unique',1000],
  ['apprentice',"The Teacher's Shadow",'Fully rank one Mastery skill.','class.fullSkills',1],
  ['equipment_full','A Complete Harness','Equip every currently available equipment slot.','equipment.slotsFilled',1],
  ['reliquary_million','Vault of the Faithful','Keep one million gold in the Reliquary.','economy.reliquary.max',1000000],
  ['items_sold',"The Merchant's Friend",'Sell one thousand items.','economy.itemsSold',1000],
  ['jewelbox','A Box of Stars','Expand the shared Jewel Box by purchasing an additional row.','equipment.jewelBoxRows',2],
  ['relic_set','A Covenant Kept','Complete an existing Covenant set.','equipment.setsCompleted',1],
  ['night_siege','The Last Watch','Complete an Endless Siege event.','events.endlessSiege',1],
  ['breach_all','The Four Breaches','Complete each campaign Eternal Breach.','campaign.breaches',4],
];
for (const [id,name,description,stat,target] of secretNames) secretRows.push([id,name,description,stat,target]);
for (const [id,name,description,stat,target] of secretRows) add(`secret.${id}`,'secrets',name,description,25,stat,target,{hidden:true,icon:'assets/ui/menu_legacy.webp'});

export const LEGACY_ACHIEVEMENTS = Object.freeze(definitions);
export const LEGACY_ACHIEVEMENT_BY_ID = Object.freeze(Object.fromEntries(definitions.map((entry) => [entry.id,entry])));
export const LEGACY_AWARD_IDS = Object.freeze(AWARD_REGISTRY.map((award) => award.id));
export const LEGACY_CREATURES = Object.freeze([...creatureRows.values()]);
export const LEGACY_ENVIRONMENTS = Object.freeze([...environments.values()]);

if (LEGACY_ACHIEVEMENT_BY_ID && Object.keys(LEGACY_ACHIEVEMENT_BY_ID).length !== definitions.length) throw new Error('Legacy achievement IDs must be unique.');
for (const entry of definitions) {
  if (!entry.id || !entry.name || !entry.description || ![5,10,25,50,100,250].includes(entry.points) || !entry.requirement?.stat || !Number.isFinite(entry.requirement.target)) throw new Error(`Invalid Legacy achievement: ${entry.id}`);
}
