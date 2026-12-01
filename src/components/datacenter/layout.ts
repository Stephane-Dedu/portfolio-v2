// Floor plan of the hall, in meters. The aisle runs along -z: a distance `d` down the
// aisle sits at z = -d, so the default camera (looking down -z) walks forward as d grows.

export type RackKind = 'gpu' | 'compute' | 'storage';
export type Side = 1 | -1;
export type Post = { side: Side; slot: number; name: string; kind: RackKind; tag: string };

export const AISLE_X = 1.8; // rack fronts face the aisle at x = ±1.8
export const RACK_W = 0.75; // along the aisle
export const RACK_D = 1.2; // front to back
export const RACK_H = 2.3;
export const PITCH = 1.15; // one rack every 1.15 m
export const TRAY_Y = 3.3; // overhead cable tray
export const TRAY_X = 2.18;
export const TILE = 0.6; // raised-floor tile
export const FLOOR_HALF = 5.4;
export const VENT_X = 1.2; // perforated tiles between |x| = 1.2 and the rack fronts
export const U = 0.0445; // one rack unit
export const U_BASE = 0.1;
export const RACK_U = 47;
export const MIN_SLOTS = 14;
export const HALL_START = -8;

/** Deterministic hash in [0, 1), so the hall looks the same on every visit. */
export function hash(a: number, b: number, c = 0) {
  let h = Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const rackStart = (slot: number) => slot * PITCH;
export const rackCenter = (slot: number) => slot * PITCH + RACK_W / 2;
export const frontX = (side: number) => side * AISLE_X;
export const z = (d: number) => -d;

export type Unit = { u: number; size: number; type: 'switch' | 'server' | 'gpu' | 'storage' | 'jbod' };

/** Fill a 47U rack from the top, the way each kind of rack is usually racked. */
export function fillRack(kind: RackKind, seed: number): Unit[] {
  const units: Unit[] = [];
  let free = RACK_U;
  const put = (size: number, type: Unit['type']) => {
    if (free - size < 0) return false;
    free -= size;
    units.push({ u: free, size, type });
    return true;
  };
  const skip = (size: number) => (free -= size);
  const roll = (i: number) => hash(seed, i, 7);

  put(1, 'switch');
  if (kind === 'gpu') {
    skip(2);
    const nodes = roll(1) < 0.5 ? 3 : 4;
    for (let i = 0; i < nodes; i++) {
      put(6, 'gpu');
      skip(1);
    }
  } else if (kind === 'storage') {
    put(1, 'switch');
    skip(1);
    for (let i = 0; i < 10; i++) put(2, 'storage');
    skip(1);
    put(4, 'jbod');
    put(4, 'jbod');
  } else {
    put(1, 'switch');
    skip(1);
    for (let i = 0; free > 4; i++) {
      const r = roll(10 + i);
      if (r < 0.1) skip(1);
      else put(r < 0.72 ? 1 : 2, 'server');
    }
  }
  return units;
}

export type Rack = { side: Side; slot: number; kind: RackKind; post: number };

export class Hall {
  readonly racks: Rack[] = [];
  readonly slots: number;
  /** postRack[i] is the index in `racks` of the rack that stands for post i */
  readonly postRack: number[] = [];

  constructor(readonly posts: Post[]) {
    const last = posts.length ? posts[posts.length - 1].slot : 0;
    this.slots = Math.max(MIN_SLOTS, last + 6);
    const byPlace = new Map(posts.map((p, i) => [`${p.side}:${p.slot}`, i]));
    for (const side of [1, -1] as const) {
      for (let slot = 0; slot < this.slots; slot++) {
        const post = byPlace.get(`${side}:${slot}`) ?? -1;
        const r = hash(slot, side === 1 ? 11 : 23, 3);
        const kind: RackKind = post >= 0 ? posts[post].kind : r < 0.42 ? 'gpu' : r < 0.8 ? 'compute' : 'storage';
        if (post >= 0) this.postRack[post] = this.racks.length;
        this.racks.push({ side, slot, kind, post });
      }
    }
  }

  get length() {
    return this.slots * PITCH;
  }

  /** Is this distance down the aisle in front of a rack? */
  inRack(d: number) {
    const slot = Math.floor(d / PITCH);
    if (slot < 0 || slot >= this.slots) return false;
    return d > rackStart(slot) && d < rackStart(slot) + RACK_W;
  }
}

/** Polyline a packet follows, as flat xyz triples in world space. */
export type Route = number[];

/** Data: along the overhead tray, down the drop, onto the rack top, over to its front. */
export function dataRoute(hall: Hall, rack: number, from: number): Route {
  const { side, slot } = hall.racks[rack];
  const x = side * TRAY_X;
  const c = rackCenter(slot);
  return [x, TRAY_Y, z(Math.min(from, c - 2)), x, TRAY_Y, z(c), x, RACK_H + 0.02, z(c), frontX(side), RACK_H - 0.08, z(c)];
}

/** Power: under the raised floor, either along the hall wall or up the aisle, to the rack. */
export function powerRoute(hall: Hall, rack: number, fromWall: boolean): Route {
  const { side, slot } = hall.racks[rack];
  const start = rackStart(slot);
  let d = Math.ceil((start + 0.05) / TILE) * TILE;
  if (d > start + RACK_W - 0.05) d = rackCenter(slot);
  const y = 0.004;
  if (fromWall) {
    const back = side * (AISLE_X + RACK_D);
    return [side * FLOOR_HALF, y, z(d), back, y, z(d), back - side * 0.35, y, z(d)];
  }
  const x = side * TILE * (Math.random() < 0.5 ? 1 : 2);
  const run = TILE * (4 + Math.floor(Math.random() * 6));
  return [x, y, z(d - run), x, y, z(d), frontX(side), y, z(d), frontX(side) + side * 0.35, y, z(d)];
}
