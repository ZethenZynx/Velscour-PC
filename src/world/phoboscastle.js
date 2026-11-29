// Compact Phobos levels: a themed outdoor approach joined to exactly three
// independently generated city wards. Existing district generation remains the
// source of each ward's streets, buildings, props, collisions and encounters.
import { A } from '../core/assets.js';
import { RNG } from '../core/util.js';
import { TW } from '../core/view.js';
import { TileMap } from './map.js';
import { townObject } from './town.js';
import { PHOBOS_DISTRICTS, PHOBOS_ENVIRONMENTS } from '../data/phobosfamily.js';
import { DISTRICTS } from '../data/phobos.js';
import { generatePhobosDistrict } from './phobosdistrict.js';

const AREA_W = 52, AREA_H = 48, MAP_W = 136, MAP_H = 142;
const areaAnchors = (rng) => {
  const left = 4 + rng.int(0, 5), right = 80 - rng.int(0, 5), top = 4 + rng.int(0, 5), lower = 69 - rng.int(0, 6);
  return [[left, top], [right, top], [Math.floor((left + right) / 2), lower]];
};

function randomThree(items, rng) {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) { const j = rng.int(0, i); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, 3);
}

function addTownFloor(floors, name, fallbackPattern) {
  const existing = floors.findIndex((floor) => floor?.name === name);
  if (existing >= 0) return existing;
  const town = A.town, rect = town?.meta?.floors?.[name], tile = town?.meta?.tile || [160, 80];
  if (town?.ground && rect) {
    floors.push({ img: town.ground, sx: rect[0], sy: rect[1], w: tile[0], h: tile[1], name, material: name, lum: 0.4, seamless: true });
    return floors.length - 1;
  }
  const fallback = floors.findIndex((floor) => fallbackPattern.test(`${floor?.name || ''} ${floor?.material || ''}`));
  return fallback >= 0 ? fallback : 0;
}

function outdoorFloorNames(environment, tileset) {
  const floors = tileset.floors.slice(); // never extend the shared biome-set cache
  const names = () => floors.map((floor) => `${floor?.name || ''} ${floor?.material || ''}`.toLowerCase());
  const pick = (re, fallback) => { const index = names().findIndex((name) => re.test(name)); return index >= 0 ? index : fallback; };
  let selected;
  if (environment === 'frostbound') selected = { ground: pick(/snow|ice|frost/, addTownFloor(floors, 'gravel', /stone|gravel/)), verge: pick(/snow|scree|gravel/, addTownFloor(floors, 'trampled_verge', /dirt|gravel/)), path: addTownFloor(floors, 'dirt', /pave|stone|gravel/) };
  else if (environment === 'sunscorched') selected = { ground: pick(/sand|dune/, addTownFloor(floors, 'dirt', /dirt|gravel/)), verge: pick(/sand|gravel/, addTownFloor(floors, 'trampled_verge', /dirt|gravel/)), path: addTownFloor(floors, 'trampled_verge', /gravel|dirt/) };
  else if (environment === 'hellfallen') selected = { ground: pick(/ash|char|soot/, addTownFloor(floors, 'mud', /mud|ash|dark/)), verge: pick(/ash|mud|scree/, addTownFloor(floors, 'gravel', /gravel|dirt/)), path: addTownFloor(floors, 'dirt', /dirt|stone|pave/) };
  else selected = { ground: addTownFloor(floors, 'grass', /grass|meadow/), verge: addTownFloor(floors, 'trampled_verge', /grass|dirt/), path: addTownFloor(floors, 'dirt', /dirt|gravel|pave/) };
  return { ...selected, entries: floors };
}

function copyArea(map, part, descriptor, at, pathClass) {
  const { x: ox, y: oy } = at, src = part.map;
  for (let y = 1; y < src.h - 1; y++) for (let x = 1; x < src.w - 1; x++) {
    const si = y * src.w + x, dx = ox + x, dy = oy + y, di = dy * map.w + dx;
    if (!src.t[si]) continue;
    map.t[di] = 1; map.v[di] = src.v[si]; map.block[di] = src.block[si];
    if (part.districtRoad?.[si]) pathClass[di] = 1;
  }
  const point = ([x, y]) => [x + ox, y + oy];
  return {
    id: descriptor.id, name: descriptor.name,
    bounds: { x: ox + 1, y: oy + 1, width: src.w - 2, height: src.h - 2 },
    center: [ox + src.w / 2, oy + src.h / 2],
    spawns: part.spawns.map((spawn) => ({ ...spawn, x: spawn.x + ox, y: spawn.y + oy, district: descriptor.id })),
    props: part.props.map((prop) => ({ ...prop, x: prop.x + ox, y: prop.y + oy, district: descriptor.id })),
    buildings: part.buildings.map((building) => ({ ...building, cx: building.cx + ox, cy: building.cy + oy, district: descriptor.id })),
    chests: part.chests.map((chest) => ({ ...chest, x: chest.x + ox, y: chest.y + oy, district: descriptor.id })),
    boss: point(part.boss), exit: point(part.exit), start: point(part.start),
  };
}

function carvePath(map, pathClass, floors, points, { halfWidth = 2, shoulders = 2, curve = false } = {}) {
  for (let segment = 1; segment < points.length; segment++) {
    const a = points[segment - 1], b = points[segment], steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2));
    for (let step = 0; step <= steps; step++) {
      const t = step / steps, bend = curve ? Math.sin(t * Math.PI) * 2.1 : 0;
      const x = a[0] + (b[0] - a[0]) * t + bend, y = a[1] + (b[1] - a[1]) * t;
      const reach = halfWidth + shoulders;
      for (let ty = Math.floor(y - reach); ty <= Math.ceil(y + reach); ty++) for (let tx = Math.floor(x - reach); tx <= Math.ceil(x + reach); tx++) {
        if (!map.inb(tx, ty)) continue;
        const dx = Math.abs(tx + 0.5 - x), dy = Math.abs(ty + 0.5 - y), d = Math.max(dx, dy), i = ty * map.w + tx;
        if (d > reach) continue;
        map.t[i] = 1; map.block[i] = 0;
        const core = d <= halfWidth;
        map.v[i] = core ? floors.path : d <= halfWidth + 1 ? floors.verge : floors.ground;
        pathClass[i] = core ? 1 : 2;
      }
    }
  }
}

function placeBoundaryWood(map, props, environment, rng, gateY) {
  const centerX = Math.floor(map.w / 2), startY = map.h - 5;
  const treePools = {
    city: ['t_ancient_oak', 't_mature_ash', 't_tall_elm', 't_medium_willow', 't_crooked_oak'],
    sunscorched: ['t_dead_oak', 't_crooked_oak', 't_wind_juniper', 't_dead_thorn'],
    frostbound: ['t_twin_birch', 't_scots_pine', 't_old_cedar', 't_medium_fir'],
    hellfallen: ['t_dead_oak', 't_storm_deadwood', 't_dead_thorn', 't_crooked_oak'],
  };
  const undergrowth = environment === 'sunscorched' || environment === 'hellfallen'
    ? ['thorn_bush', 'dry_reeds', 'fieldstone_cluster'] : ['leafy_shrub', 'moss_boulder', 'thorn_bush'];
  const treeNames = treePools[environment] || treePools.city;
  const k = (TW / (A.town?.meta?.tile?.[0] || 64)) * 1.38;
  for (let y = gateY; y <= startY; y++) {
    const half = Math.min(34, 17 + Math.floor((y - gateY) * 0.72));
    for (const side of [-1, 1]) {
      const edge = centerX + side * (half - 3);
      for (let x = Math.floor(edge) - 1; x <= Math.floor(edge) + 1; x++) if (map.inb(x, y)) {
        const i = y * map.w + x;
        if (map.t[i]) map.block[i] = 1; // solid, visible woodland edge; no apparent walkable gaps
        (map.phobosBoundary ||= new Uint8Array(map.w * map.h))[i] = 1;
      }
      const row = y - gateY;
      if (row % 2 === 0 && map.inb(Math.floor(edge), y)) {
        const name = (row % 6 === 0 || row % 6 === 2) ? treeNames[rng.int(0, treeNames.length - 1)] : undergrowth[rng.int(0, undergrowth.length - 1)];
        const spr = townObject(name);
        if (spr) props.push({ kind: 'scatter', x: edge + 0.5, y: y + 0.5, spr, k: name.startsWith('t_') ? k : k * 0.78, flip: rng.chance(0.5), fixed: true, tree: name.startsWith('t_'), phobosBoundary: true });
      }
    }
  }
}

/** Generate one short Phobos approach, one small castle and three eligible wards. */
export function generatePhobosCastle(depth, biome, tileset, seed) {
  const rng = new RNG((Number(seed) || 1) >>> 0), environment = PHOBOS_ENVIRONMENTS.find((entry) => entry.id === biome.phobosEnvironment) || PHOBOS_ENVIRONMENTS[0];
  const eligible = PHOBOS_DISTRICTS.filter((district) => environment.eligible.includes(district.id));
  if (eligible.length < 3) throw new Error(`Phobos ${environment.id} has fewer than three eligible districts`);
  const selected = randomThree(eligible, rng), anchors = areaAnchors(rng);
  const floorVariants = outdoorFloorNames(environment.id, tileset), pathClass = new Uint8Array(MAP_W * MAP_H), map = new TileMap(MAP_W, MAP_H);
  const areas = [], props = [], buildings = [], allSpawns = [], allChests = [];
  const districtSeed = () => Math.imul(rng.int(1, 0x7fffffff), 0x9e3779b1) >>> 0;
  for (let i = 0; i < selected.length; i++) {
    const descriptor = selected[i], source = DISTRICTS.find((district) => district.id === descriptor.id) || DISTRICTS[0];
    const part = generatePhobosDistrict(depth, { ...biome, phobosDistrict: descriptor.id }, tileset, districtSeed(), descriptor, { width: AREA_W, height: AREA_H });
    const area = copyArea(map, part, descriptor, { x: anchors[i][0], y: anchors[i][1] }, pathClass);
    areas.push(area); props.push(...area.props); buildings.push(...area.buildings);
    // Keep the prior single-district encounter budget: six packs across the castle.
    const encounterChoices = area.spawns.length >= 3 ? [0, 2] : area.spawns.map((_, n) => n).slice(0, 2);
    for (const index of encounterChoices) if (area.spawns[index]) allSpawns.push(area.spawns[index]);
    allChests.push(...area.chests);
  }

  const centers = areas.map((area) => area.center), pathWidth = 2;
  // Link the two northern wards and the southern ward through one continuous street junction.
  carvePath(map, pathClass, floorVariants, [centers[0], centers[1]], { halfWidth: pathWidth });
  carvePath(map, pathClass, floorVariants, [centers[0], [centers[0][0], centers[2][1]], centers[2]], { halfWidth: pathWidth });

  const outdoorStart = [centerXOf(map) + 0.5, MAP_H - 5.5];
  const approachGate = [centers[2][0], areas[2].bounds.y + areas[2].bounds.height - 1];
  const grassStart = [centers[2][0], approachGate[1] + 1];
  // A small grass clearing opens around the player; the central worn-earth road
  // leads from that clearing into the third ward and onward to both other wards.
  for (let y = grassStart[1]; y <= MAP_H - 2; y++) {
    const t = (y - grassStart[1]) / Math.max(1, MAP_H - 2 - grassStart[1]);
    const half = Math.min(37, 18 + t * 18), pathX = centers[2][0] + Math.sin(t * Math.PI) * 1.1;
    for (let x = Math.floor(pathX - half); x <= Math.ceil(pathX + half); x++) {
      if (!map.inb(x, y)) continue;
      const i = y * map.w + x, d = Math.abs(x + 0.5 - pathX);
      map.t[i] = 1; map.block[i] = 0;
      map.v[i] = d <= 2.5 ? floorVariants.path : d <= 4 ? floorVariants.verge : floorVariants.ground;
      pathClass[i] = d <= 2.5 ? 1 : d <= 4 ? 2 : 0;
    }
  }
  carvePath(map, pathClass, floorVariants, [approachGate, outdoorStart], { halfWidth: 2, shoulders: 2, curve: true });
  placeBoundaryWood(map, props, environment.id, rng, grassStart[1] + 4);

  // The district at the back of the approached route hosts the one required boss;
  // ordinary wards remain ordinary encounters even if their registry has other lords.
  const bossAreaIndex = rng.int(0, areas.length - 1), bossArea = areas[bossAreaIndex];
  const bossDistrict = DISTRICTS.find((district) => district.id === bossArea.id) || DISTRICTS[0];
  const bossPoint = bossArea.boss;
  const exitArea = areas[(bossAreaIndex + 1 + rng.int(0, 1)) % areas.length];
  const exitPoint = exitArea.exit;
  const selectedChest = allChests.length ? allChests[rng.int(0, allChests.length - 1)] : null;

  // Build the combined perimeter once. The marker is consumed by buildWalls so
  // accessibility repairs can rebuild the wall map without losing the shorter art.
  map.phobosReducedWalls = true;
  map.phobosPath = pathClass;
  map.buildWalls(tileset, () => rng.next());
  const townFloors = floorVariants.entries;
  const appendedFloorCount = townFloors.length - tileset.floors.length;
  const phobosFloorEntries = appendedFloorCount > 0 ? townFloors : null;

  const bossPool = bossDistrict.bosses.map((entry) => typeof entry === 'string' ? entry : entry?.id).filter(Boolean);
  return {
    map, rooms: [], props, buildings, torches: [], wallHangings: [],
    start: outdoorStart, exit: exitPoint, boss: bossPoint, seed: Number(seed) >>> 0,
    district: bossArea.id, districts: areas.map((area) => area.id), areas,
    phobosEnvironment: environment.id,
    phobosFloorEntries,
    chests: selectedChest ? [{ ...selectedChest }] : [],
    spawns: allSpawns,
    bossDistrict: bossArea.id, bossPool,
    exterior: { start: outdoorStart, gate: approachGate, pathClass },
  };
}

function centerXOf(map) { return Math.floor(map.w / 2); }
