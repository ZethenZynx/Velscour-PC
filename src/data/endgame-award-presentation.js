import { AWARD_FAMILIES, AWARD_REGISTRY, SECRET_AWARDS, UNRANKED_AWARD } from './endgame-awards.js';

const FAMILY_STYLE = Object.freeze({
  traditional_metals:{effect:'forging-sparks',sound:'metal-clang',color:'#d9ad63',secondary:'#fff0bd'},
  fantasy_metals:{effect:'arcane-runes',sound:'enchanted-forge',color:'#ae83ee',secondary:'#5de4ed'},
  gemstones:{effect:'crystal-sparkle',sound:'crystal-chime',color:'#75d8e8',secondary:'#fff2cd'},
  combined_materials:{effect:'prismatic-burst',sound:'layered-magic',color:'#efb867',secondary:'#aa7cf0'},
  rare_gemstones:{effect:'refracted-light',sound:'delicate-crystal',color:'#b987ee',secondary:'#75d8ee'},
  minerals:{effect:'stone-fragments',sound:'stone-crack',color:'#c58b59',secondary:'#b9a58b'},
  adventurer:{effect:'glowing-crest',sound:'heroic-flourish',color:'#e7c77b',secondary:'#72d3be'},
  prestige:{effect:'royal-rays',sound:'royal-fanfare',color:'#f2cd75',secondary:'#f7ebc4'},
  fantasy_power:{effect:'expanding-aura',sound:'ethereal-resonance',color:'#bc8cff',secondary:'#63dfe9'},
  military:{effect:'metallic-shockwave',sound:'war-drum',color:'#c6a16e',secondary:'#dd5546'},
  scholarly:{effect:'floating-glyphs',sound:'arcane-whisper',color:'#90aee4',secondary:'#d7bdff'},
  renown:{effect:'golden-particles',sound:'triumphant-chime',color:'#edc865',secondary:'#fff1ba'},
  warrior:{effect:'crossing-weapons',sound:'sword-clash',color:'#df7960',secondary:'#f1cd75'},
  hunter:{effect:'projectile-trails',sound:'bowstring',color:'#a6c875',secondary:'#dfc37a'},
  destruction:{effect:'contained-blast',sound:'deep-impact',color:'#ef7957',secondary:'#ffd47a'},
  assassin:{effect:'emerging-shadows',sound:'blade-unsheathe',color:'#a993c6',secondary:'#e2d5ee'},
  defender:{effect:'shield-aura',sound:'shield-impact',color:'#79b8cb',secondary:'#d2bc7b'},
  speed:{effect:'lightning-trails',sound:'wind-rush',color:'#78d8f0',secondary:'#d7f8ff'},
  beasts:{effect:'spectral-claws',sound:'beast-growl',color:'#d29d68',secondary:'#b4d979'},
  dragons:{effect:'draconic-flame',sound:'dragon-roar',color:'#df664d',secondary:'#ffbe53'},
  undead:{effect:'necrotic-mist',sound:'ghost-whisper',color:'#8ed29a',secondary:'#6b9dba'},
  celestial_beings:{effect:'radiant-light',sound:'angelic-choir',color:'#f0d990',secondary:'#a6d8ff'},
  infernal_beings:{effect:'hellfire-eruption',sound:'demonic-growl',color:'#ed654e',secondary:'#a34fff'},
  mythical_birds:{effect:'falling-feathers',sound:'wing-flutter',color:'#ea9660',secondary:'#f4d170'},
  fire:{effect:'flame-burst',sound:'fire-ignition',color:'#f18444',secondary:'#ffd17a'},
  cosmic:{effect:'orbiting-stars',sound:'cosmic-resonance',color:'#af91f4',secondary:'#71d9ef'},
  time:{effect:'temporal-distortion',sound:'clock-chime',color:'#8fcad9',secondary:'#e9d18d'},
  trees:{effect:'vines-and-leaves',sound:'rustling-leaves',color:'#9cc66d',secondary:'#e0d17d'},
  fortune:{effect:'scattering-coins',sound:'coin-jingle',color:'#f3c94f',secondary:'#f9e8a2'},
  relics:{effect:'ancient-seal',sound:'mystical-hum',color:'#c6a3de',secondary:'#ddbd81'},
});

const NAME_STYLE = Object.freeze({
  Ruby:'#ed4c58', Emerald:'#45cc75', Sapphire:'#4b8ce6', Diamond:'#b8f3ff', Moon:'#a9c9ef',
  Moonstone:'#b8d7ff', Adamantite:'#ba79ed', Mithril:'#8ccce6', Rhodium:'#e2edf3', Gold:'#f2c94c',
  Phoenix:'#ff8a35', 'Eternal Phoenix':'#ffad3f', Lich:'#8dcc78', King:'#f1cb62', Emperor:'#ffdf82',
  Raven:'#aaa0bb', 'Eternal Flame':'#ff7634', 'Black Hole':'#b990ee', 'World Tree':'#a9d474',
  Unranked:'#aaa9a6', 'Red Beryl':'#ef5353', Alexandrite:'#8bd5ce', 'Black Opal':'#ba9de9',
  'Solar Flare':'#ff9d34', Supernova:'#ff926d', Cosmos:'#a59af4', Warlord:'#d18f60',
});

const EFFECT_BY_NAME = Object.freeze({
  Moon:'crescent-sweep', Ruby:'crimson-refraction', Phoenix:'fiery-wing-flourish',
  'Eternal Phoenix':'immortal-wing-flourish', Raven:'feather-mist', Lich:'spectral-skull-rune',
  King:'crown-shimmer', Emperor:'imperial-crown-rays', Adamantite:'rune-shockwave',
  'Eternal Flame':'everlasting-fire-ring', 'Black Hole':'inward-gravity-vortex',
  'World Tree':'growing-vine-canopy', 'Treasure Chest':'chest-opening-sparkle',
  'One Against All':'lone-warrior-stand', 'Infernal Sovereign':'demonic-crown-eruption',
  Diamond:'crystalline-prism-flash', Rhodium:'silver-forge-flare',
});

const SOUND_BY_NAME = Object.freeze({
  Ruby:'bright-red-crystal', Moon:'soft-lunar-chime', Phoenix:'wing-cry-and-ignition',
  Raven:'feather-flutter-and-call', Lich:'necrotic-whisper', King:'regal-horn-interval',
  Adamantite:'deep-rune-resonance', 'Eternal Flame':'supernatural-fire-rise',
  'Black Hole':'low-cosmic-pull', 'World Tree':'woodland-rustle', 'Treasure Chest':'latch-and-coins',
});

const SECRET_ART = Object.freeze({
  'secret.untouchable':{color:'#9ee8ee',effect:'pristine-ward',sound:'glass-ward'},
  'secret.one_against_all':{color:'#ef8865',effect:'lone-warrior-encircled',sound:'warrior-defiance'},
  'secret.deathless':{color:'#c3d3e0',effect:'unbroken-candle-skull',sound:'silver-bell'},
  'secret.the_last_second':{color:'#e5d28a',effect:'final-hourglass-grain',sound:'single-clock-tick'},
  'secret.against_all_odds':{color:'#d8b7ed',effect:'defiant-flower-and-blades',sound:'rising-hope'},
  'secret.perfect_storm':{color:'#8ed5f1',effect:'storm-eye-lightning',sound:'contained-thunder'},
  'secret.absolute_dominion':{color:'#d99bf2',effect:'dominion-crown-chains',sound:'imperial-shadow'},
  'secret.beyond_mortal_limits':{color:'#f4d280',effect:'broken-luminous-chains',sound:'ascending-brass'},
  'secret.the_collector':{color:'#edca62',effect:'reliquary-trophy-orbit',sound:'relic-and-coins'},
  'secret.walking_apocalypse':{color:'#ea816b',effect:'contained-apocalypse-aura',sound:'apocalypse-toll'},
  'secret.fatebreaker':{color:'#b8a0ec',effect:'snapped-fate-thread',sound:'shattered-rune'},
  'secret.velscour_s_bane':{color:'#f3544d',effect:'demon-skull-pierced',sound:'demon-fall'},
});

const hash = (value) => {
  let result = 2166136261;
  for (const char of String(value)) result = Math.imul(result ^ char.charCodeAt(0), 16777619);
  return result >>> 0;
};

function inferredColor(award, familyId) {
  if (NAME_STYLE[award.name]) return NAME_STYLE[award.name];
  if (familyId === 'gemstones' || familyId === 'rare_gemstones') {
    const hue = hash(award.name) % 360;
    return 'hsl(' + hue + ' 67% 70%)';
  }
  return FAMILY_STYLE[familyId]?.color || '#c9bda4';
}

function soundProfile(award, familyId, rank, salt, signature = '') {
  const family = FAMILY_STYLE[familyId] || {};
  const root = 196 + salt % 360;
  const style = signature || SOUND_BY_NAME[award.name] || family.sound || 'mystical-hum';
  const familyStyle = family.sound || style;
  const identity = `${style} ${familyStyle}`.toLowerCase();
  const timbre = /wind|feather|whisper|mist|shadow|leaves|rustle/.test(identity) ? 'airy-noise'
    : /growl|roar|drum|impact|crack|explosion|clash|fire|hellfire/.test(identity) ? 'rough-impact'
    : /choir|fanfare|flourish|horn|resonance|rune|arcane|magic|hum/.test(identity) ? 'layered-resonance'
    : /coin|clang|forge|metal|blade|crystal|chime|bell/.test(identity) ? 'bright-metal'
    : 'soft-tone';
  return Object.freeze({
    id:award.id, style, timbre,
    familyStyle, rootHz:root,
    partialHz:Object.freeze([root * (rank >= 8 ? 1.5 : 1.25), root * (rank >= 9 ? 2.5 : 2)]),
    waveform:['sine','triangle','sawtooth'][salt % 3],
    durationMs:Math.min(780, 340 + rank * 42), intensity:Math.min(1, 0.42 + rank * 0.065),
    attackMs:rank >= 8 ? 32 : 9, decayMs:rank >= 8 ? 460 : 220,
    variation:salt % 97, soundId:award.id,
  });
}

function createPresentation(award) {
  if (award.id === UNRANKED_AWARD.id) return Object.freeze({
    id:award.id, asset:award.asset, name:award.name, nameColor:'#aaa9a6', family:'unranked', rank:0, secret:false,
    reveal:Object.freeze({effect:'ash-and-unfinished-rune',color:'#aaa9a6',secondary:'#68696d',intensity:0.38,durationMs:420,seed:hash(award.id),particles:6}),
    sound:soundProfile(award,'relics',0,hash(award.id),'muted-ash-rustle'), idleEffect:null,
  });
  const secret = award.id.startsWith('secret.');
  const familyId = secret ? 'secrets' : award.id.split('.')[0];
  const family = FAMILY_STYLE[familyId];
  const rank = secret ? 10 : Number(award.rank) || 1;
  const seed = hash(award.id);
  const uniqueSecret = SECRET_ART[award.id];
  const color = uniqueSecret?.color || inferredColor(award,familyId);
  const exceptional = secret || rank >= 8;
  return Object.freeze({
    id:award.id, asset:award.asset, name:award.name, nameColor:color, family:familyId, rank, secret,
    reveal:Object.freeze({
      effect:uniqueSecret?.effect || EFFECT_BY_NAME[award.name] || family?.effect || 'ancient-seal',
      color, secondary:family?.secondary || '#f0d0ff',
      intensity:secret ? 1.25 : Math.min(1.16,0.34+rank*0.085),
      durationMs:secret ? 1380 : 440+rank*48,
      seed, particles:secret ? 25 : 7+rank*2, variation:seed%13,
    }),
    sound:soundProfile(award,familyId,rank,seed,uniqueSecret?.sound || ''),
    idleEffect:exceptional ? Object.freeze({
      type:uniqueSecret?.effect || EFFECT_BY_NAME[award.name] || family?.effect || 'soft-shimmer',
      color, secondary:family?.secondary || '#f0d0ff', periodMs:secret ? 3300 : 4600+seed%1800,
      strength:secret ? 0.22 : 0.10+((seed>>>8)%5)*0.015,
    }) : null,
  });
}

export const AWARD_PRESENTATION_REGISTRY = Object.freeze(AWARD_REGISTRY.map(createPresentation));
export const AWARD_PRESENTATION_BY_ID = new Map(AWARD_PRESENTATION_REGISTRY.map((item) => [item.id,item]));
export const AWARD_FAMILY_PRESENTATIONS = FAMILY_STYLE;
export const SECRET_AWARD_PRESENTATIONS = Object.freeze(SECRET_AWARDS.map((award) => AWARD_PRESENTATION_BY_ID.get(award.id)));
export function awardPresentation(id) { return AWARD_PRESENTATION_BY_ID.get(id) || AWARD_PRESENTATION_BY_ID.get(UNRANKED_AWARD.id); }
