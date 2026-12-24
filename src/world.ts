// A small block world seen in isometric. You can turn it in quarter turns.
// Two tiles count as joined when they *look* side by side on screen, even if
// one is really further away and higher up. That is the whole trick.

export type V3 = [number, number, number];
export type Level = {
  name: string; place: string; n: number; // footprint is n × n
  blocks: V3[];        // solid blocks [X, Y, Z]
  ghostA: V3[];        // solid while the switch is off
  ghostB: V3[];        // solid while the switch is on
  buttons: V3[];       // blocks whose top is a switch
  start: V3; lamp: V3; // blocks you start on / must reach
  par: number;         // fewest quarter turns
};

export const key3 = (p: V3) => `${p[0]},${p[1]},${p[2]}`;

// Turn physical cell (X, Z) by r quarter turns about the centre of the footprint.
export function turn(p: V3, r: number, n: number): V3 {
  const [X, Y, Z] = p;
  switch (((r % 4) + 4) % 4) {
    case 0: return [X, Y, Z];
    case 1: return [n - 1 - Z, Y, X];
    case 2: return [n - 1 - X, Y, n - 1 - Z];
    default: return [Z, Y, n - 1 - X];
  }
}

export function solidSet(L: Level, sw: number): Set<string> {
  const s = new Set<string>();
  for (const b of L.blocks) s.add(key3(b));
  for (const b of sw ? L.ghostB : L.ghostA) s.add(key3(b));
  return s;
}

// A tile is the top of a block with nothing sitting on it.
export function tiles(L: Level, solid: Set<string>): V3[] {
  const out: V3[] = [];
  for (const k of solid) { const [x, y, z] = k.split(",").map(Number); if (!solid.has(key3([x, y + 1, z]))) out.push([x, y, z]); }
  return out;
}

// Screen key of a tile's top in view r. Blocks one step along (1,1,1) land on the same spot.
export function screenKey(p: V3, r: number, n: number): [number, number, number] {
  const [x, y, z] = turn(p, r, n);
  return [x - z, x + z - 2 * y, x + y + z]; // u, v, depth (bigger = nearer)
}

// Hidden when a nearer block covers its top completely.
function hidden(p: V3, r: number, n: number, solidR: Set<string>) {
  const [x, y, z] = turn(p, r, n);
  for (let k = 1; k < 12; k++) if (solidR.has(key3([x + k, y + 1 + k, z + k]))) return true;
  return false;
}

export type View = { visible: Map<string, V3>; at: Map<string, V3>; tiles: V3[] };
// Which tile you actually see at each screen spot in view r.
export function view(L: Level, sw: number, r: number): View {
  const solid = solidSet(L, sw);
  const solidR = new Set<string>();
  for (const k of solid) solidR.add(key3(turn(k.split(",").map(Number) as V3, r, L.n)));
  const at = new Map<string, V3>();
  const ts = tiles(L, solid);
  const depth = new Map<string, number>();
  for (const t of ts) {
    if (hidden(t, r, L.n, solidR)) continue;
    const [u, v, d] = screenKey(t, r, L.n);
    const sk = `${u},${v}`;
    if (!at.has(sk) || d > depth.get(sk)!) { at.set(sk, t); depth.set(sk, d); }
  }
  const visible = new Map<string, V3>();
  for (const t of at.values()) visible.set(key3(t), t);
  return { visible, at, tiles: ts };
}

const STEPS: [number, number][] = [[1, 1], [-1, -1], [-1, 1], [1, -1]];
export function neighbours(p: V3, r: number, L: Level, v: View): V3[] {
  const [u, w] = screenKey(p, r, L.n);
  const out: V3[] = [];
  for (const [du, dv] of STEPS) { const t = v.at.get(`${u + du},${w + dv}`); if (t) out.push(t); }
  return out;
}

// True when two tiles are really next to each other, no trick involved.
export const honest = (a: V3, b: V3) => a[1] === b[1] && Math.abs(a[0] - b[0]) + Math.abs(a[2] - b[2]) === 1;

export const isButton = (L: Level, p: V3) => L.buttons.some((b) => key3(b) === key3(p));

// Shortest walk in one view, for tapping a tile.
export function path(L: Level, sw: number, r: number, from: V3, to: V3): V3[] | null {
  const v = view(L, sw, r);
  const goal = key3(to);
  const prev = new Map<string, string | null>([[key3(from), null]]);
  const q: V3[] = [from];
  const pos = new Map<string, V3>([[key3(from), from]]);
  while (q.length) {
    const c = q.shift()!;
    const ck = key3(c);
    if (ck === goal) {
      const out: V3[] = []; let k: string | null = ck;
      while (k) { out.unshift(pos.get(k)!); k = prev.get(k)!; }
      return out;
    }
    // stepping onto a switch ends the walk there, so only allow it as the goal
    if (ck !== key3(from) && isButton(L, c)) continue;
    for (const nb of neighbours(c, r, L, v)) { const nk = key3(nb); if (!prev.has(nk)) { prev.set(nk, ck); pos.set(nk, nb); q.push(nb); } }
  }
  return null;
}

export function reachable(L: Level, sw: number, r: number, from: V3): Set<string> {
  const v = view(L, sw, r);
  const seen = new Set<string>([key3(from)]);
  const q: V3[] = [from];
  while (q.length) {
    const c = q.shift()!;
    if (c !== from && isButton(L, c)) continue;
    for (const nb of neighbours(c, r, L, v)) { const k = key3(nb); if (!seen.has(k)) { seen.add(k); q.push(nb); } }
  }
  return seen;
}

// Fewest quarter turns from the start to the lamp. Walking is free. Returns -1 if impossible.
export function solve(L: Level, opts: { honestOnly?: boolean; noSwitch?: boolean } = {}): { turns: number; tricks: number } {
  type S = { p: V3; r: number; sw: number; t: number; tricks: number };
  const sk = (s: S) => `${key3(s.p)}|${s.r}|${s.sw}`;
  const dist = new Map<string, number>();
  const dq: S[] = [{ p: L.start, r: 0, sw: 0, t: 0, tricks: 0 }];
  const views = new Map<string, View>();
  const getView = (sw: number, r: number) => { const k = `${sw}${r}`; if (!views.has(k)) views.set(k, view(L, sw, r)); return views.get(k)!; };
  while (dq.length) {
    const s = dq.shift()!;
    const k = sk(s);
    if (dist.has(k) && dist.get(k)! <= s.t) continue;
    dist.set(k, s.t);
    if (key3(s.p) === key3(L.lamp)) return { turns: s.t, tricks: s.tricks };
    const v = getView(s.sw, s.r);
    for (const nb of neighbours(s.p, s.r, L, v)) {
      if (opts.honestOnly && !honest(s.p, nb)) continue;
      let sw = s.sw;
      if (isButton(L, nb)) { if (opts.noSwitch) continue; sw = 1 - sw; }
      dq.unshift({ p: nb, r: s.r, sw, t: s.t, tricks: s.tricks + (honest(s.p, nb) ? 0 : 1) });
    }
    for (const d of [1, 3]) dq.push({ p: s.p, r: (s.r + d) % 4, sw: s.sw, t: s.t + 1, tricks: s.tricks });
  }
  return { turns: -1, tricks: 0 };
}
