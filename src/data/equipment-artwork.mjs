// Central, lazy equipment artwork registry. Asset manifests register only files
// that ship in the build; requesting one ID never loads an entire category.
import { GAME_BUILD_ID } from './build-version.js';
import { EQUIPMENT_ARTWORK_RUNTIME_MANIFEST } from './equipment-artwork-runtime-manifest.js';
export const EQUIPMENT_ARTWORK_CACHE_LIMIT = 48;
const assets = new Map();
const images = new Map();
let cacheClock = 0;

/** Parse the stable, persisted equipment artwork identifier into its lookup facets. */
export function parseEquipmentArtworkId(id) {
  if (typeof id !== 'string') return null;
  let match = /^equipment:ring:tier-(\d{2}):v(\d+)$/.exec(id);
  if (match) return Object.freeze({ category: 'ring', theme: 'universal', rarityTier: Number(match[1]), variant: Number(match[2]) });
  match = /^equipment:necklace:material-(\d+):v(\d+)$/.exec(id);
  if (match) return Object.freeze({ category: 'necklace', theme: 'universal', materialGrade: Number(match[1]), variant: Number(match[2]) });
  match = /^equipment:(weapon|offhand|head|shoulders|body|bracers|hands|belt|cloak|legs|feet):(universal|[a-z0-9_-]+):material-(\d+):v(\d+)$/.exec(id);
  if (match) return Object.freeze({ category: match[1], theme: match[2], materialGrade: Number(match[3]), variant: Number(match[4]) });
  match = /^equipment:trinket:(sacred-relics|dark-relics|magical-artifacts|martial-natural-charms):v(\d+)$/.exec(id);
  if (match) return Object.freeze({ category: 'trinket', theme: match[1], materialGrade: null, variant: Number(match[2]) });
  match = /^class:([a-z0-9_-]+):([a-z0-9_-]+)$/.exec(id);
  if (match) return Object.freeze({ category: 'class-catalog', theme: match[1], materialGrade: null, variant: match[2] });
  match = /^equipment:([a-z0-9_-]+):([a-z0-9_-]+):legacy-([a-zA-Z0-9_-]+)$/.exec(id);
  if (match) return Object.freeze({ category: match[1], theme: match[2], materialGrade: null, variant: `legacy-${match[3]}` });
  return null;
}

const equipmentRoot = 'assets/equipment/generated/';
for (let tier = 1; tier <= 20; tier++) {
  const id = `equipment:ring:tier-${String(tier).padStart(2, '0')}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}rings/ring_tier_${String(tier).padStart(2, '0')}.png`);
}
for (let grade = 0; grade < 8; grade++) for (let variant = 1; variant <= 2; variant++) {
  const id = `equipment:necklace:material-${grade}:v${variant}`;
  registerEquipmentArtwork(id, `${equipmentRoot}necklaces/necklace_grade_${String(grade).padStart(2, '0')}_v${variant}.png`);
}
registerEquipmentArtwork('equipment:necklace:material-8:v1', `${equipmentRoot}necklaces/necklace_grade_08_v1.png`);
registerEquipmentArtwork('equipment:necklace:material-9:v1', `${equipmentRoot}necklaces/necklace_grade_09_v1.png`);

// Universal first-pass coverage for the new equipment categories. Every icon
// remains lazy-loaded through the same bounded registry cache.
for (const [category, folder] of [['shoulders', 'shoulders'], ['bracers', 'bracers'], ['belt', 'belts'], ['cloak', 'cloaks']]) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:${category}:universal:material-${grade}:v1`;
    registerEquipmentArtwork(id, `${equipmentRoot}${folder}/${category}_grade_${String(grade).padStart(2, '0')}_v1.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, visualScope: 'universal-category-coverage',
    });
  }
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:cloak:universal:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}cloaks/cloak_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'universal-category-coverage',
  });
}
for (let variant = 1; variant <= 9; variant++) {
  const id = `equipment:trinket:magical-artifacts:v${variant}`;
  registerEquipmentArtwork(id, `${equipmentRoot}trinkets/trinket_grade_${String(variant - 1).padStart(2, '0')}_v${variant}.png`, {
    sourceType: 'original-generated-for-project', visualScope: 'universal-trinket-theme',
  });
}
for (let variant = 1; variant <= 9; variant++) {
  const id = `equipment:trinket:sacred-relics:v${variant}`;
  registerEquipmentArtwork(id, `${equipmentRoot}trinkets/sacred-relics/trinket_grade_${String(variant - 1).padStart(2, '0')}_v${variant}.png`, {
    sourceType: 'original-generated-for-project', visualScope: 'universal-trinket-theme',
  });
}
for (let variant = 1; variant <= 9; variant++) {
  const id = `equipment:trinket:dark-relics:v${variant}`;
  registerEquipmentArtwork(id, `${equipmentRoot}trinkets/dark-relics/trinket_grade_${String(variant - 1).padStart(2, '0')}_v${variant}.png`, {
    sourceType: 'original-generated-for-project', visualScope: 'universal-trinket-theme',
  });
}
for (let variant = 1; variant <= 9; variant++) {
  const id = `equipment:trinket:martial-natural-charms:v${variant}`;
  registerEquipmentArtwork(id, `${equipmentRoot}trinkets/martial-natural-charms/trinket_grade_${String(variant - 1).padStart(2, '0')}_v${variant}.png`, {
    sourceType: 'original-generated-for-project', visualScope: 'universal-trinket-theme',
  });
}
for (let grade = 0; grade < 9; grade++) for (let variant = 1; variant <= 2; variant++) {
  const id = `equipment:shoulders:paladin:material-${grade}:v${variant}`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/paladin/shoulders_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'paladin-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:necromancer:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/necromancer/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'necromancer-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:necromancer:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/necromancer/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'necromancer-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:ranger:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/ranger/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'ranger-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:ranger:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/ranger/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'ranger-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) for (let variant = 1; variant <= 2; variant++) {
  const id = `equipment:bracers:paladin:material-${grade}:v${variant}`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/paladin/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'paladin-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:monk:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/monk/bracers_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'monk-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:monk:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/monk/bracers_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'monk-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:belt:paladin:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}belts/paladin/belt_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'paladin-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:belt:barbarian:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}belts/barbarian/belt_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'barbarian-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:belt:barbarian:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}belts/barbarian/belt_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'barbarian-themed-visual-only',
  });
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:belt:ranger:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}belts/ranger/belt_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'ranger-themed-visual-only',
    });
  }
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:belt:wizard:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}belts/wizard/belt_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'wizard-themed-visual-only',
    });
  }
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:belt:necromancer:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}belts/necromancer/belt_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'necromancer-themed-visual-only',
    });
  }
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:belt:dragoon:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}belts/dragoon/belt_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'dragoon-themed-visual-only',
    });
  }
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:belt:totem_master:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}belts/totem_master/belt_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'totem-master-themed-visual-only',
    });
  }
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:belt:death_knight:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}belts/death_knight/belt_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'death-knight-themed-visual-only',
    });
  }
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:belt:astronomer:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}belts/astronomer/belt_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'astronomer-themed-visual-only',
    });
  }
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:barbarian:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/barbarian/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'barbarian-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:barbarian:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/barbarian/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'barbarian-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:wizard:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/wizard/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'wizard-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:wizard:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/wizard/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'wizard-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:death_knight:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/death_knight/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'death-knight-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:death_knight:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/death_knight/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'death-knight-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:death_knight:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/death_knight/bracers_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'death-knight-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:death_knight:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/death_knight/bracers_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'death-knight-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:necromancer:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/necromancer/bracers_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'necromancer-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:necromancer:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/necromancer/bracers_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'necromancer-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:barbarian:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/barbarian/bracers_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'barbarian-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:barbarian:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/barbarian/bracers_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'barbarian-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:ranger:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/ranger/bracers_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'ranger-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:ranger:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/ranger/bracers_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'ranger-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:monk:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/monk/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'monk-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:monk:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/monk/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'monk-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:wizard:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/wizard/bracers_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'wizard-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:wizard:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/wizard/bracers_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'wizard-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:dragoon:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/dragoon/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'dragoon-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:dragoon:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/dragoon/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'dragoon-themed-visual-only',
  });
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:bracers:dragoon:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}bracers/dragoon/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'dragoon-themed-visual-only',
    });
  }
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:totem_master:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/totem_master/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'totem-master-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:totem_master:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/totem_master/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'totem-master-themed-visual-only',
  });
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:bracers:totem_master:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}bracers/totem_master/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'totem-master-themed-visual-only',
    });
  }
}

for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:carrion_witch:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/carrion_witch/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'carrion-witch-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:carrion_witch:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/carrion_witch/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'carrion-witch-themed-visual-only',
  });
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:bracers:carrion_witch:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}bracers/carrion_witch/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'carrion-witch-themed-visual-only',
    });
  }
}

for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:bard:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/bard/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'bard-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:bard:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/bard/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'bard-themed-visual-only',
  });
}

for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:slime_lord:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/slime_lord/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'slime-lord-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:slime_lord:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/slime_lord/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'slime-lord-themed-visual-only',
  });
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:bracers:slime_lord:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}bracers/slime_lord/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'slime-lord-themed-visual-only',
    });
  }
}

for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:boomerang_knight:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/boomerang_knight/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'boomerang-knight-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:boomerang_knight:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/boomerang_knight/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'boomerang-knight-themed-visual-only',
  });
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:bracers:boomerang_knight:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}bracers/boomerang_knight/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'boomerang-knight-themed-visual-only',
    });
  }
}

for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:lancer:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/lancer/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'lancer-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:lancer:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/lancer/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'lancer-themed-visual-only',
  });
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:bracers:lancer:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}bracers/lancer/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'lancer-themed-visual-only',
    });
  }
}

for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:dragon_knight:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/dragon_knight/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'dragon-knight-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:dragon_knight:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/dragon_knight/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'dragon-knight-themed-visual-only',
  });
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:bracers:dragon_knight:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}bracers/dragon_knight/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'dragon-knight-themed-visual-only',
    });
  }
}

for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:ninja:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/ninja/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'ninja-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:ninja:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/ninja/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'ninja-themed-visual-only',
  });
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:bracers:ninja:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}bracers/ninja/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'ninja-themed-visual-only',
    });
  }
}

for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:rogue:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/rogue/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'rogue-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:rogue:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/rogue/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'rogue-themed-visual-only',
  });
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:bracers:rogue:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}bracers/rogue/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'rogue-themed-visual-only',
    });
  }
}

for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:bard:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/bard/bracers_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'bard-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:bracers:bard:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}bracers/bard/bracers_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'bard-themed-visual-only',
  });
}

for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:gunner:material-${grade}:v1`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/gunner/shoulders_grade_${String(grade).padStart(2, '0')}_v1.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 1, visualScope: 'gunner-themed-visual-only',
  });
}
for (let grade = 0; grade < 9; grade++) {
  const id = `equipment:shoulders:gunner:material-${grade}:v2`;
  registerEquipmentArtwork(id, `${equipmentRoot}shoulders/gunner/shoulders_grade_${String(grade).padStart(2, '0')}_v2.png`, {
    sourceType: 'original-generated-for-project', materialGrade: grade, variant: 2, visualScope: 'gunner-themed-visual-only',
  });
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:bracers:gunner:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}bracers/gunner/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'gunner-themed-visual-only',
    });
  }
}

for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:shoulders:astronomer:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}shoulders/astronomer/shoulders_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'astronomer-themed-visual-only',
    });
  }
}
for (let variant = 1; variant <= 2; variant++) {
  for (let grade = 0; grade < 9; grade++) {
    const id = `equipment:bracers:astronomer:material-${grade}:v${variant}`;
    registerEquipmentArtwork(id, `${equipmentRoot}bracers/astronomer/bracers_grade_${String(grade).padStart(2, '0')}_v${variant}.png`, {
      sourceType: 'original-generated-for-project', materialGrade: grade, variant, visualScope: 'astronomer-themed-visual-only',
    });
  }
}

export function registerEquipmentArtwork(id, url, metadata = {}) {
  if (typeof id !== 'string' || !id || typeof url !== 'string' || !url) throw new TypeError('Equipment artwork needs a stable ID and URL.');
  const facets = parseEquipmentArtworkId(id);
  if (!facets && metadata.allowCustomId !== true) throw new TypeError(`Unrecognized equipment artwork ID: ${id}`);
  const existing = assets.get(id);
  if (existing && existing.url !== url) throw new Error(`Equipment artwork ID already maps to another file: ${id}`);
  assets.set(id, Object.freeze({ id, ...facets, url, ...metadata }));
}

/** Register a static manifest without loading any bitmap until an item is rendered. */
export function registerEquipmentArtworkManifest(records) {
  if (!Array.isArray(records)) throw new TypeError('Equipment artwork manifest must be an array.');
  for (const record of records) registerEquipmentArtwork(record.id, record.url, record);
  return records.length;
}

// The provenance manifest is the authoritative registration source. These
// entries are metadata-only; requestEquipmentArtwork remains lazy and bounded.
registerEquipmentArtworkManifest(EQUIPMENT_ARTWORK_RUNTIME_MANIFEST);

export function equipmentArtworkRecord(id) { return assets.get(id) || null; }
const ARTWORK_CATEGORIES = new Set(['shoulders', 'bracers', 'belt', 'cloak']);
const clampGrade = (value) => Math.max(0, Math.min(9, Math.floor(Number(value) || 0)));
const CLASS_ART_THEME = Object.freeze({ arcane_sorcerer: 'astronomer' });

/** Choose the best registered category artwork for one saved/generated item.
 * The result is deterministic; callers persist it on the item so later loads
 * retain the same art. A newly registered class design can supersede a saved
 * universal fallback, while an already suitable class design stays stable.
 */
export function resolveEquipmentArtworkId(item, classTheme = null) {
  if (!item || item.type !== 'gear' || !ARTWORK_CATEGORIES.has(item.slot)) return null;
  const category = item.slot;
  const current = parseEquipmentArtworkId(item.artId);
  const currentTheme = current?.category === category && current.theme !== 'universal' ? current.theme : '';
  const requestedTheme = String(item.artCls || item.classId || classTheme || currentTheme || 'universal');
  const theme = CLASS_ART_THEME[requestedTheme] || requestedTheme;
  const grade = clampGrade(item.tier);
  const rarityTier = Number(item.equipmentTier ?? item.rarity);
  const applicable = (record) => {
    const range = record.rarityRange;
    if (!range) return true;
    const low = Array.isArray(range) ? Number(range[0]) : Number(range.min);
    const high = Array.isArray(range) ? Number(range[1]) : Number(range.max);
    return !Number.isFinite(rarityTier) || ((!Number.isFinite(low) || rarityTier >= low) && (!Number.isFinite(high) || rarityTier <= high));
  };
  const matching = [...assets.values()].filter(record => record.category === category && applicable(record));
  if (!matching.length) return null;
  const score = (record) => {
    const classSpecific = record.theme === theme && theme !== 'universal';
    const universal = record.theme === 'universal';
    const rank = classSpecific ? 0 : universal ? 1 : 2;
    const gradeDistance = record.materialGrade == null ? 0 : Math.abs(record.materialGrade - grade);
    return [rank, gradeDistance];
  };
  matching.sort((a, b) => {
    const sa = score(a), sb = score(b);
    return sa[0] - sb[0] || sa[1] - sb[1] || String(a.id).localeCompare(String(b.id));
  });
  const best = matching[0];
  // Keep a currently selected variation whenever it is tied with the best
  // available visual priority and grade. This avoids rerolling stable art IDs.
  const currentRecord = assets.get(item.artId);
  if (currentRecord?.category === category) {
    const oldScore = score(currentRecord), bestScore = score(best);
    if (oldScore[0] === bestScore[0] && oldScore[1] === bestScore[1]) return currentRecord.id;
  }
  return best.id;
}
/** A stable renderer contract for categories whose dedicated artwork is deferred. */
export function equipmentArtworkFallback(id) {
  const facets = parseEquipmentArtworkId(id);
  if (!facets) return null;
  const renderer = facets.category === 'trinket' ? 'trinket-medallion'
    : facets.category === 'ring' ? 'ring-band'
      : facets.category === 'necklace' ? 'necklace-pendant'
        : facets.category === 'class-catalog' ? 'class-catalog-art'
          : 'slot-art';
  return Object.freeze({ id, ...facets, renderer, fallback: true });
}
export function registeredEquipmentArtworkIds() { return [...assets.keys()]; }
export function equipmentArtworkCacheStats() {
  return { registered: assets.size, cached: images.size, limit: EQUIPMENT_ARTWORK_CACHE_LIMIT };
}

function trimImageCache() {
  while (images.size > EQUIPMENT_ARTWORK_CACHE_LIMIT) {
    let oldestId = null, oldestUse = Infinity;
    for (const [id, entry] of images) if (entry.lastUse < oldestUse) { oldestUse = entry.lastUse; oldestId = id; }
    if (oldestId === null) break;
    const entry = images.get(oldestId);
    if (entry?.image) { entry.image.onload = entry.image.onerror = null; entry.image.src = ''; }
    images.delete(oldestId);
  }
}

/** Start loading one registered icon and return its eventual bitmap; unregistered artwork stays on the existing fallback. */
export function requestEquipmentArtwork(id, onReady = null) {
  const asset = assets.get(id);
  if (!asset || typeof Image === 'undefined') return null;
  let entry = images.get(id);
  if (entry) { entry.lastUse = ++cacheClock; return entry.status === 'ready' ? entry.image : null; }
  const image = new Image();
  entry = { image, status: 'loading', lastUse: ++cacheClock };
  images.set(id, entry);
  image.onload = () => {
    entry.status = 'ready'; entry.lastUse = ++cacheClock; trimImageCache();
    if (typeof onReady === 'function') onReady(image, asset);
  };
  image.onerror = () => { entry.status = 'failed'; entry.lastUse = ++cacheClock; trimImageCache(); };
  image.decoding = 'async';
  image.src = `${asset.url}${asset.url.includes('?') ? '&' : '?'}v=${encodeURIComponent(GAME_BUILD_ID)}`;
  trimImageCache();
  return null;
}

export function clearEquipmentArtworkCache() {
  for (const entry of images.values()) if (entry?.image) { entry.image.onload = entry.image.onerror = null; entry.image.src = ''; }
  images.clear();
}
