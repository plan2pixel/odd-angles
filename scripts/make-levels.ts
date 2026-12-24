// Builds src/levels.json. Each level is a few floating walkways. A level is kept only when
// you can't reach the lamp by honest walking, it needs at least one quarter turn, and
// (for switch levels) it can't be solved without the switch.
import { writeFileSync } from "node:fs";
import { solve, tiles, solidSet, key3, type Level, type V3 } from "../src/world.ts";

let seed = 20261224;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

type Spec = { name: string; place: string; n: number; beams: [number, number]; minTurns: number; minTricks: number; sw: boolean };
const SPECS: Spec[] = [
  { name: "First Light", place: "the Paper Pier", n: 4, beams: [2, 2], minTurns: 0, minTricks: 1, sw: false },
  { name: "Quarter Turn", place: "Lilac Steps", n: 4, beams: [2, 3], minTurns: 1, minTricks: 1, sw: false },
  { name: "Two Bridges", place: "Peach Harbour", n: 5, beams: [3, 3], minTurns: 1, minTricks: 2, sw: false },
  { name: "Around the Back", place: "Fold Point", n: 5, beams: [3, 4], minTurns: 2, minTricks: 2, sw: false },
  { name: "Tall Tale", place: "Lantern Rock", n: 5, beams: [4, 4], minTurns: 2, minTricks: 2, sw: false },
  { name: "Long Way Round", place: "Cardboard Cove", n: 6, beams: [4, 5], minTurns: 3, minTricks: 3, sw: false },
  { name: "The Switch", place: "Clockwork Quay", n: 5, beams: [3, 3], minTurns: 1, minTricks: 1, sw: true },
  { name: "Up and Over", place: "Rooftop Garden", n: 6, beams: [4, 5], minTurns: 3, minTricks: 3, sw: false },
  { name: "Mirror Walk", place: "Glass Lake", n: 6, beams: [4, 4], minTurns: 2, minTricks: 2, sw: true },
  { name: "Stairwell", place: "Ivory Tower", n: 6, beams: [5, 5], minTurns: 3, minTricks: 4, sw: false },
  { name: "Night Ferry", place: "Indigo Docks", n: 6, beams: [4, 5], minTurns: 3, minTricks: 3, sw: true },
  { name: "Last Lamp", place: "Starlight Hill", n: 7, beams: [5, 6], minTurns: 4, minTricks: 4, sw: true },
];

function beam(n: number): V3[] {
  const y = ri(1, 4), len = ri(2, Math.min(4, n)), alongX = rnd() < 0.5;
  const a = ri(0, n - len), b = ri(0, n - 1);
  return Array.from({ length: len }, (_, i) => (alongX ? [a + i, y, b] : [b, y, a + i]) as V3);
}

function attempt(sp: Spec): Level | null {
  const blocks = new Map<string, V3>();
  const beams: V3[][] = [];
  const count = ri(sp.beams[0], sp.beams[1]);
  for (let i = 0; i < count; i++) {
    const bm = beam(sp.n);
    if (bm.some((p) => [...blocks.values()].some((q) => Math.abs(q[0] - p[0]) + Math.abs(q[2] - p[2]) <= 0 && Math.abs(q[1] - p[1]) <= 1))) return null;
    beams.push(bm);
    for (const p of bm) blocks.set(key3(p), p);
  }
  // a pillar under one block of each beam, for looks and so nothing floats
  for (const bm of beams) { const p = bm[ri(0, bm.length - 1)]; for (let y = 0; y < p[1]; y++) { const q: V3 = [p[0], y, p[2]]; blocks.set(key3(q), q); } }
  let ghostB: V3[] = [], buttons: V3[] = [];
  const startBeam = beams[0], lampBeam = beams[beams.length - 1];
  const start = startBeam[0], lamp = lampBeam[lampBeam.length - 1];
  if (sp.sw) {
    // one more walkway that only appears once the switch is pressed
    const gb = beam(sp.n);
    if (gb.some((p) => [...blocks.values()].some((q) => q[0] === p[0] && q[2] === p[2] && Math.abs(q[1] - p[1]) <= 1))) return null;
    ghostB = gb;
    const mid = beams[ri(1, beams.length - 2 < 1 ? 1 : beams.length - 2)];
    if (!mid) return null;
    const b = mid[ri(0, mid.length - 1)];
    if (key3(b) === key3(start) || key3(b) === key3(lamp)) return null;
    buttons = [b];
  }
  const L: Level = { name: sp.name, place: sp.place, n: sp.n, blocks: [...blocks.values()], ghostA: [], ghostB, buttons, start, lamp, par: 0 };
  const ts = new Set(tiles(L, solidSet(L, 0)).map(key3));
  if (!ts.has(key3(start)) || !ts.has(key3(lamp))) return null;
  for (const b of buttons) if (!ts.has(key3(b))) return null;
  const s = solve(L);
  if (s.turns < sp.minTurns || s.turns < 0 || s.turns > sp.minTurns + 1 || s.tricks < sp.minTricks) return null;
  if (solve(L, { honestOnly: true }).turns >= 0) return null;
  if (sp.sw && solve(L, { noSwitch: true }).turns >= 0) return null;
  L.par = s.turns;
  return L;
}

const out: Level[] = [];
for (const sp of SPECS) {
  let L: Level | null = null;
  for (let i = 0; i < 400000 && !L; i++) L = attempt(sp);
  if (!L) throw new Error(`no level for ${sp.name}`);
  out.push(L);
  console.log(`${L.name.padEnd(16)} n${L.n} blocks ${L.blocks.length} par ${L.par} ${L.buttons.length ? "switch" : ""}`);
}
writeFileSync(new URL("../src/levels.json", import.meta.url), JSON.stringify(out));
