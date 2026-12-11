export const DAMAGE_GROUP_WINDOW = 0.12;
export const DAMAGE_GROUP_RADIUS = 3.25;
const CELL_SIZE = 4;
const MAX_GROUPS = 128;
const cellKey = (x, y) => `${Math.floor(x / CELL_SIZE)},${Math.floor(y / CELL_SIZE)}`;

/** Small fixed-window spatial aggregator. It stores values, not floating text objects. */
export class DamageNumberAggregator {
  constructor() { this.active = []; this.bins = new Map(); this.pool = []; }

  add(event, now, emit) {
    if (!event || !(Number(event.weight) > 0)) return false;
    this.flush(now, emit);
    const x = Number(event.x) || 0, y = Number(event.y) || 0;
    const cx = Math.floor(x / CELL_SIZE), cy = Math.floor(y / CELL_SIZE), r2 = DAMAGE_GROUP_RADIUS ** 2;
    let best = null, bestD2 = r2;
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
      const bucket = this.bins.get(`${gx},${gy}`);
      if (!bucket) continue;
      for (const group of bucket) {
        if (group.world !== event.world || group.flow !== (event.style === 'hurt' ? 'hurt' : 'deal')) continue;
        const dx = group.x - x, dy = group.y - y, d2 = dx * dx + dy * dy;
        if (d2 <= bestD2) { best = group; bestD2 = d2; }
      }
    }
    if (!best) {
      if (this.active.length >= MAX_GROUPS) this.flushOldest(emit);
      best = this.pool.pop() || { colors: new Map() };
      best.world = event.world; best.flow = event.style === 'hurt' ? 'hurt' : 'deal';
      best.startedAt = now; best.expiresAt = now + DAMAGE_GROUP_WINDOW; best.weight = 0;
      best.amount = 0; best.x = 0; best.y = 0; best.z = 0; best.critical = false; best.direct = false; best.dot = false;
      best.key = cellKey(x, y); best.colors.clear();
      this.active.push(best);
      let bucket = this.bins.get(best.key);
      if (!bucket) this.bins.set(best.key, bucket = []);
      bucket.push(best);
    }
    const weight = Number(event.weight), prior = best.weight, total = prior + weight;
    best.x = (best.x * prior + x * weight) / total;
    best.y = (best.y * prior + y * weight) / total;
    best.z = (best.z * prior + (Number(event.z) || 0) * weight) / total;
    best.weight = total;
    best.amount += Number(event.amount) || 0;
    best.critical ||= event.style === 'crit';
    best.direct ||= event.style === 'hit' || event.style === 'crit';
    best.dot ||= event.style === 'dot';
    const palette = Array.isArray(event.color) ? event.color : [[event.color || '#e0d8c8', 1]];
    let paletteWeight = 0;
    for (const entry of palette) if (Array.isArray(entry) && Number(entry[1]) > 0) paletteWeight += Number(entry[1]);
    if (paletteWeight > 0) for (const [color, share] of palette) {
      const colorWeight = weight * Number(share) / paletteWeight;
      if (colorWeight > 0) best.colors.set(color || '#e0d8c8', (best.colors.get(color || '#e0d8c8') || 0) + colorWeight);
    }
    return true;
  }

  flush(now, emit, currentWorld = undefined, force = false) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const group = this.active[i];
      if (!force && group.expiresAt > now && (currentWorld === undefined || group.world === currentWorld)) continue;
      this.remove(i);
      if (currentWorld === undefined || group.world === currentWorld) emit(group);
      this.release(group);
    }
  }

  flushOldest(emit) {
    if (!this.active.length) return;
    let index = 0;
    for (let i = 1; i < this.active.length; i++) if (this.active[i].startedAt < this.active[index].startedAt) index = i;
    const group = this.active[index];
    this.remove(index); emit(group); this.release(group);
  }

  remove(index) {
    const group = this.active[index];
    this.active.splice(index, 1);
    const bucket = this.bins.get(group.key);
    if (bucket) {
      const position = bucket.indexOf(group);
      if (position >= 0) bucket.splice(position, 1);
      if (!bucket.length) this.bins.delete(group.key);
    }
  }

  release(group) {
    group.colors.clear(); group.world = null;
    if (this.pool.length < MAX_GROUPS) this.pool.push(group);
  }

  clear() {
    for (const group of this.active) this.release(group);
    this.active.length = 0; this.bins.clear();
  }

  get pendingCount() { return this.active.length; }
}
