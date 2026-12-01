// Loads the spell effects (docs/SPELL_FX.md): each themed file's DEFS joins the registry in gfx/spellfx.js.
import { register } from './spellfx.js';
import { DEFS as STORM } from './spellfx_storm.js';
import { DEFS as FIRE } from './spellfx_fire.js';
import { DEFS as BEAM } from './spellfx_beam.js';
import { DEFS as ARCANE } from './spellfx_arcane.js';
import { DEFS as FOE } from './spellfx_foe.js';
// phase 2: the looks every class shares, by family (melee swings and motion; buffs, auras, heals, curses and summons;
// missiles; novas, zones, fissures, rains and strikes)
import { DEFS as MELEE } from './spellfx_melee.js';
import { DEFS as AURA } from './spellfx_aura.js';
import { DEFS as MISSILE } from './spellfx_missile.js';
import { DEFS as GROUND } from './spellfx_ground.js';
// phase 2b: orbits, blinks and chains; traps, corpses, breath cones and channelled beams
import { DEFS as ORBIT } from './spellfx_orbit.js';
import { DEFS as TRAP } from './spellfx_trap.js';

for (const d of [STORM, FIRE, BEAM, ARCANE, FOE, MELEE, AURA, MISSILE, GROUND, ORBIT, TRAP]) register(d);
