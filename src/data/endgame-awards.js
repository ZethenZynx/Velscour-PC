// Hidden Infinite Endgame performance awards. Names, identities and scoring
// live here so adding a family never requires changes to the run evaluator.
const familyRows = [
  ['traditional_metals','Traditional Metals','completionSpeed',['Copper','Iron','Bronze','Silver','Gold','Platinum','Palladium','Iridium','Rhodium']],
  ['fantasy_metals','Fantasy Metals','combatEfficiency',['Copper','Iron','Bronze','Silver','Gold','Platinum','Mithril','Orichalcum','Adamantite']],
  ['gemstones','Gemstones','enemyClearance',['Quartz','Garnet','Amethyst','Aquamarine','Topaz','Emerald','Sapphire','Ruby','Diamond']],
  ['combined_materials','Combined Materials','overall',['Bronze','Silver','Gold','Platinum','Emerald','Sapphire','Ruby','Diamond','Adamantite']],
  ['rare_gemstones','Rare Gemstones','rareEnemies',['Agate','Moonstone','Peridot','Tanzanite','Spinel','Alexandrite','Black Opal','Red Beryl','Musgravite']],
  ['minerals','Minerals','destructibles',['Flint','Hematite','Pyrite','Malachite','Obsidian','Labradorite','Celestite','Painite','Taaffeite']],
  ['adventurer','Adventurer','optionalObjectives',['Novice','Apprentice','Journeyman','Adept','Expert','Master','Grandmaster','Legendary','Mythic']],
  ['prestige','Prestige','eliteEnemies',['Commoner','Squire','Knight','Baron','Viscount','Count','Duke','King','Emperor']],
  ['fantasy_power','Fantasy Power','bossPerformance',['Mortal','Awakened','Ascendant','Exalted','Transcendent','Immortal','Celestial','Divine','Eternal']],
  ['military','Military','enemyGroups',['Recruit','Soldier','Corporal','Sergeant','Lieutenant','Captain','Commander','General','Warlord']],
  ['scholarly','Scholarly','skillVariety',['Initiate','Student','Scribe','Scholar','Sage','Magister','Archmage','Archon','Oracle']],
  ['renown','Renown','combatUptime',['Unknown','Recognized','Notable','Distinguished','Celebrated','Renowned','Illustrious','Glorious','Immortalized']],
  ['warrior','Warrior','effectiveDamage',['Brawler','Fighter','Duelist','Gladiator','Veteran','Champion','Conqueror','Vanquisher','Paragon']],
  ['hunter','Hunter','enemyVariety',['Tracker','Scout','Trapper','Huntsman','Stalker','Predator','Apex Hunter','Behemoth Slayer','Godslayer']],
  ['destruction','Destruction','areaDamage',['Spark','Fracture','Rupture','Devastation','Havoc','Catastrophe','Calamity','Annihilation','Oblivion']],
  ['assassin','Assassin','rapidKills',['Cutpurse','Rogue','Ambusher','Cutthroat','Executioner','Shadowblade','Nightstalker','Phantom','Deathbringer']],
  ['defender','Defender','defense',['Guard','Sentinel','Protector','Guardian','Warden','Bulwark','Bastion','Aegis','Unbreakable']],
  ['speed','Speed','traversal',['Breeze','Gust','Gale','Squall','Tempest','Cyclone','Thunderbolt','Meteor','Lightspeed']],
  ['beasts','Beasts','beastEnemies',['Rat','Fox','Wolf','Boar','Bear','Direwolf','Manticore','Chimera','Behemoth']],
  ['dragons','Dragons','dragonEnemies',['Whelp','Drake','Wyvern','Wyrm','Dragon','Elder Dragon','Ancient Dragon','Primordial Dragon','World Serpent']],
  ['undead','Undead','undeadEnemies',['Skeleton','Zombie','Ghoul','Wraith','Revenant','Vampire','Lich','Dreadlord','Death Eternal']],
  ['celestial_beings','Celestial Beings','celestialEnemies',['Acolyte','Disciple','Templar','Seraph','Cherubim','Virtue','Dominion','Archangel','Empyrean']],
  ['infernal_beings','Infernal Beings','demonEnemies',['Imp','Fiend','Hellhound','Demon','Archdemon','Hell Knight','Demon Prince','Demon Lord','Infernal Sovereign']],
  ['mythical_birds','Mythical Birds','flyingEnemies',['Sparrow','Raven','Falcon','Eagle','Roc','Griffin','Thunderbird','Phoenix','Eternal Phoenix']],
  ['fire','Fire','killStreak',['Ember','Cinder','Flame','Blaze','Inferno','Firestorm','Hellfire','Solar Flare','Eternal Flame']],
  ['cosmic','Cosmic','criticalPerformance',['Stardust','Comet','Moon','Planet','Star','Nebula','Supernova','Black Hole','Cosmos']],
  ['time','Time','cooldownEfficiency',['Moment','Second','Minute','Hour','Epoch','Aeon','Timeless','Infinity','Eternity']],
  ['trees','Trees','exploration',['Willow','Birch','Maple','Ash','Oak','Ironwood','Elderwood','Worldroot','World Tree']],
  ['fortune','Fortune','goldCollected',['Penny','Purse','Pouch','Strongbox','Treasure Chest','Hoard','Fortune',"King's Ransom",'Boundless Wealth']],
  ['relics','Relics','treasureDiscoveries',['Fragment','Trinket','Curio','Keepsake','Artifact','Heirloom','Sacred Relic','Divine Relic','Primordial Relic']],
];

// Rank thresholds are normalized 0..1. A metric returns a normalized score and
// an eligible flag; families without a relevant opportunity are ineligible.
// The first band guarantees Copper for every successful timed run; subsequent
// bands follow the requested ten-percent time-remaining steps.
export const AWARD_RANK_THRESHOLDS = Object.freeze([Number.EPSILON,0.10,0.20,0.30,0.40,0.50,0.60,0.70,0.80]);
export const AWARD_FAMILIES = Object.freeze(familyRows.map(([id,name,metric,names]) => Object.freeze({
  id, name, metric, ranks: Object.freeze(names.map((label,index)=>Object.freeze({
    id:`${id}.${String(index+1).padStart(2,'0')}`, rank:index+1, name:label,
    asset:`assets/ui/endgame-awards/${id}/${String(index+1).padStart(2,'0')}.webp`,
  }))),
})));

export const SECRET_AWARDS = Object.freeze([
  ['untouchable','Untouchable'],['one_against_all','One Against All'],['deathless','Deathless'],
  ['the_last_second','The Last Second'],['against_all_odds','Against All Odds'],['perfect_storm','Perfect Storm'],
  ['absolute_dominion','Absolute Dominion'],['beyond_mortal_limits','Beyond Mortal Limits'],['the_collector','The Collector'],
  ['walking_apocalypse','Walking Apocalypse'],['fatebreaker','Fatebreaker'],["velscour_s_bane","Velscour’s Bane"],
].map(([id,name])=>Object.freeze({id:`secret.${id}`,name,asset:`assets/ui/endgame-awards/secrets/${id}.webp`})));

export const UNRANKED_AWARD = Object.freeze({id:'unranked',name:'Unranked',asset:'assets/ui/endgame-awards/unranked.webp'});
export const AWARD_REGISTRY = Object.freeze([
  ...AWARD_FAMILIES.flatMap((family)=>family.ranks), ...SECRET_AWARDS, UNRANKED_AWARD,
]);

const ids = new Set(AWARD_REGISTRY.map((award)=>award.id));
if (AWARD_FAMILIES.length !== 30 || AWARD_FAMILIES.some((f)=>f.ranks.length !== 9) || ids.size !== 283 || AWARD_REGISTRY.length !== 283) {
  throw new Error('Infinite Endgame award registry must contain 30×9 ranked awards, 12 secrets and Unranked.');
}

export function awardById(id) { return AWARD_REGISTRY.find((award)=>award.id===id) || null; }
