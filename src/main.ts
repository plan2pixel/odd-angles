import LEVELS from "./levels.json";
import { view, path, reachable, neighbours, honest, isButton, key3, solidSet, type Level, type V3 } from "./world";
import { store } from "./store";
import { sfx, unlockAudio, isMuted, setMuted } from "./sound";

const levels = LEVELS as unknown as Level[];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $("cv") as HTMLCanvasElement, g = cv.getContext("2d")!;

// Dusk to night, one sky per place.
type Pal = { sky: [string, string, string]; block: string; night?: boolean };
const PALS: Pal[] = [
  { sky: ["#ffd7b0", "#f6a6a1", "#b48ac9"], block: "#fff1e0" },
  { sky: ["#f9c9d4", "#c9a7d8", "#7d6bb3"], block: "#f6eaff" },
  { sky: ["#ffe0a8", "#ffab91", "#d27a9b"], block: "#fff4e2" },
  { sky: ["#c8f0e0", "#a3c9e8", "#8d84c9"], block: "#f3fbf7" },
  { sky: ["#ffd29a", "#f39a7b", "#7c5aa6"], block: "#ffefdc" },
  { sky: ["#f7d9b5", "#d9a48b", "#8b6a8f"], block: "#f3dcc0" },
  { sky: ["#ffc6a5", "#e58fa6", "#5e4b8b"], block: "#fde9e2" },
  { sky: ["#d7f2c2", "#f6c1a0", "#8a6bb5"], block: "#f6fbee" },
  { sky: ["#bfe3f2", "#9eb7e5", "#5a5a9e"], block: "#eef7ff" },
  { sky: ["#f0d0e8", "#a990cf", "#43407f"], block: "#fbf3ff" },
  { sky: ["#7f74c9", "#4b3f8f", "#1f1a45"], block: "#e5e0ff", night: true },
  { sky: ["#5b4d9e", "#2f2766", "#120f2e"], block: "#efe8ff", night: true },
];
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",")})`; };

// ---------- State ----------
let best: Record<number, number> = store.get("best", {});
let idx = 0, L: Level = levels[0], P: Pal = PALS[0];
let mode: "menu" | "play" | "paused" | "won" = "menu";
let sw = 0, r = 0, turns = 0;
let theta = 0;                 // shown angle in quarter turns (can be fractional)
let player: V3 = [0, 0, 0];
let walk: { path: V3[]; i: number; t0: number } | null = null;
let ghostT = 0, litT = 0, sparkT = 0, coach = false;
let reach = new Set<string>();
let sparks: [number, number][] = [];

const unlocked = () => Math.min(levels.length - 1, Math.max(-1, ...Object.keys(best).map(Number)) + 1);
const totalStars = () => Object.values(best).reduce((a, b) => a + b, 0);
const snapped = () => Math.abs(theta - Math.round(theta)) < 0.001 && !drag;

function load(i: number) {
  idx = i; L = levels[i]; P = PALS[i % PALS.length];
  sw = 0; r = 0; theta = 0; rTarget = 0; turns = 0; player = L.start; walk = null; ghostT = 0; litT = 0; sparks = [];
  mode = "play";
  for (const id of ["start", "album", "win", "pause"]) $(id).hidden = true;
  $("hud").hidden = false; $("dock").hidden = false;
  $("h-name").textContent = `${i + 1}. ${L.name}`;
  $("h-sub").textContent = L.place;
  $("c-par").textContent = String(L.par);
  coach = i === 0 && !store.get("coached", false);
  $("coach").hidden = !coach;
  paintMeter(); refreshReach(false); resize();
}
function paintMeter() { $("c-turns").textContent = String(turns); $("dock").querySelector(".meter")!.classList.toggle("over", turns > L.par); }

function refreshReach(feedback: boolean) {
  const before = reach;
  reach = reachable(L, sw, r, player);
  if (!feedback) return;
  const fresh = [...reach].filter((k) => !before.has(k));
  if (fresh.length && before.size) {
    // sparkle where a trick path has just lined up
    const v = view(L, sw, r);
    sparks = [];
    for (const k of reach) {
      const t = k.split(",").map(Number) as V3;
      for (const nb of neighbours(t, r, L, v)) if (!honest(t, nb) && reach.has(key3(nb)) && (fresh.includes(k) || fresh.includes(key3(nb)))) {
        const a = topCentre(t), b = topCentre(nb); sparks.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      }
    }
    if (sparks.length) { sparkT = performance.now(); sfx.join(); }
    if (reach.has(key3(L.lamp)) && !before.has(key3(L.lamp))) toast("The lamp is in reach!");
  }
}

function turnBy(d: number) {
  if (mode !== "play" || walk) return;
  unlockAudio();
  r = (((r + d) % 4) + 4) % 4; turns += Math.abs(d);
  rTarget += d;
  sfx.turn(); hideCoach();
  paintMeter();
  setTimeout(() => refreshReach(true), 230);
}
let rTarget = 0;

function tapAt(x: number, y: number) {
  if (mode !== "play" || walk || !snapped()) return;
  unlockAudio();
  const t = pick(x, y);
  if (!t) return;
  if (key3(t) === key3(player)) return;
  const p = path(L, sw, r, player, t);
  if (!p) { sfx.nope(); toast("Can't get there from here. Try turning the world."); tapMiss = { x, y, t0: performance.now() }; return; }
  hideCoach();
  walk = { path: p, i: 0, t0: performance.now() };
}
let tapMiss: { x: number; y: number; t0: number } | null = null;

const SEG = 170;
function stepWalk(now: number) {
  if (!walk) return;
  while (walk && now - walk.t0 >= SEG) {
    walk.i++; walk.t0 += SEG;
    player = walk.path[walk.i];
    sfx.step();
    if (walk.i >= walk.path.length - 1) {
      walk = null;
      if (isButton(L, player)) { sw = 1 - sw; ghostT = now; sfx.press(); toast(sw ? "Click! Something unfolded." : "Click! It folded away."); }
      if (key3(player) === key3(L.lamp)) return win();
      refreshReach(true);
    }
  }
}

function win() {
  mode = "won"; litT = performance.now(); hideCoach();
  const s = turns <= L.par ? 3 : turns <= L.par + 2 ? 2 : 1;
  const first = best[idx] === undefined;
  if (!best[idx] || s > best[idx]) { best[idx] = s; store.set("best", best); }
  sfx.lit();
  setTimeout(() => {
    if (mode !== "won") return;
    ($("pc-img") as HTMLImageElement).src = cv.toDataURL("image/jpeg", 0.8);
    $("pc-greet").textContent = `Greetings from ${L.place}`;
    $("pc-num").textContent = String(idx + 1);
    $("pc-stars").textContent = "★".repeat(s) + "☆".repeat(3 - s);
    $("pc-line").textContent = `You turned the world ${turns} time${turns === 1 ? "" : "s"}. The best is ${L.par}.${first && idx < levels.length - 1 ? " A new place is open." : ""}${idx === levels.length - 1 ? " Every lamp is lit. Thank you!" : ""}`;
    ($("btn-next") as HTMLButtonElement).hidden = idx >= levels.length - 1;
    $("win").hidden = false; $("dock").hidden = true;
  }, 1300);
}

let toastT = 0;
function toast(m: string) { const t = $("toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toastT); toastT = window.setTimeout(() => t.classList.remove("show"), 2200); }
function hideCoach() { if (coach) { coach = false; $("coach").hidden = true; store.set("coached", true); } }

// ---------- Projection ----------
let W = 0, H = 0, dpr = 1, S = 40, OX = 0, OY = 0, maxY = 1;
let sky: HTMLCanvasElement | null = null;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  maxY = Math.max(...L.blocks.map((b) => b[1]), ...L.ghostB.map((b) => b[1]), 1) + 1;
  const top = 70, bottom = 100;
  const n = L.n;
  S = Math.min((W * 0.88) / (2 * n), (H - top - bottom) / (n + maxY + 0.6));
  S = Math.max(14, Math.min(S, 90));
  OX = W / 2;
  OY = top + (H - top - bottom - (n + maxY) * S) / 2 + maxY * S;
  sky = paintSky();
}
addEventListener("resize", resize);

function proj(X: number, Y: number, Z: number, th = theta): [number, number] {
  const c = L.n / 2, a = (th * Math.PI) / 2, cs = Math.cos(a), sn = Math.sin(a);
  const x = c + (X - c) * cs - (Z - c) * sn, z = c + (X - c) * sn + (Z - c) * cs;
  return [OX + (x - z) * S, OY + ((x + z) / 2 - Y) * S - (L.n / 2) * S * 0.5];
}
function depthOf(X: number, Y: number, Z: number) {
  const c = L.n / 2, a = (theta * Math.PI) / 2, cs = Math.cos(a), sn = Math.sin(a);
  return c + (X - c) * cs - (Z - c) * sn + Y + c + (X - c) * sn + (Z - c) * cs;
}
const topCentre = (t: V3) => proj(t[0] + 0.5, t[1] + 1, t[2] + 0.5);

// ---------- Drawing ----------
function paintSky() {
  const c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height;
  const k = c.getContext("2d")!;
  const gr = k.createLinearGradient(0, 0, 0, c.height);
  gr.addColorStop(0, P.sky[2]); gr.addColorStop(0.55, P.sky[1]); gr.addColorStop(1, P.sky[0]);
  k.fillStyle = gr; k.fillRect(0, 0, c.width, c.height);
  let s = idx * 977 + 13; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  if (P.night) { k.fillStyle = "#fff"; for (let i = 0; i < 90; i++) { k.globalAlpha = 0.3 + rnd() * 0.6; k.beginPath(); k.arc(rnd() * c.width, rnd() * c.height * 0.6, (0.6 + rnd() * 1.2) * dpr, 0, 7); k.fill(); } k.globalAlpha = 1; }
  // low sun or moon
  const sx = c.width * (0.2 + rnd() * 0.6), sy = c.height * 0.8, sr = Math.min(c.width, c.height) * 0.16;
  const sg = k.createRadialGradient(sx, sy, 0, sx, sy, sr * 2.4);
  sg.addColorStop(0, P.night ? "rgba(255,250,230,0.55)" : "rgba(255,240,200,0.9)"); sg.addColorStop(0.4, P.night ? "rgba(255,250,230,0.12)" : "rgba(255,220,170,0.35)"); sg.addColorStop(1, "rgba(255,220,170,0)");
  k.fillStyle = sg; k.fillRect(0, 0, c.width, c.height);
  k.fillStyle = P.night ? "#fdf6e3" : "#fff3d6"; k.beginPath(); k.arc(sx, sy, sr * 0.45, 0, 7); k.fill();
  // paper clouds
  for (let i = 0; i < 5; i++) {
    const cx = rnd() * c.width, cy = c.height * (0.12 + rnd() * 0.55), w = (60 + rnd() * 90) * dpr;
    k.fillStyle = P.night ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.32)";
    k.beginPath(); k.ellipse(cx, cy, w, w * 0.22, 0, 0, 7); k.ellipse(cx + w * 0.35, cy - w * 0.12, w * 0.45, w * 0.2, 0, 0, 7); k.fill();
  }
  return c;
}

type Item = { d: number; draw: () => void };
function poly(pts: [number, number][], fill: string, stroke?: string) {
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath();
  g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); }
}

function cube(b: V3, kind: "solid" | "ghost", alpha: number, now: number) {
  const [X, Y, Z] = b;
  const a = (theta * Math.PI) / 2, cs = Math.cos(a), sn = Math.sin(a);
  const edge = "rgba(44,35,80,0.28)";
  g.globalAlpha = alpha;
  // the four sides, each drawn if it faces us
  const faces: [number, number, [number, number][]][] = [
    [cs, sn, [[X + 1, Z], [X + 1, Z + 1]]],
    [-cs, -sn, [[X, Z + 1], [X, Z]]],
    [-sn, cs, [[X + 1, Z + 1], [X, Z + 1]]],
    [sn, -cs, [[X, Z], [X + 1, Z]]],
  ];
  for (const [nx, nz, [[x1, z1], [x2, z2]]] of faces) {
    if (nx + nz <= 0.001) continue;
    const t = (1 - (nx - nz) / Math.SQRT2) / 2;
    const col = kind === "ghost" ? "rgba(255,255,255,0.25)" : mix(P.block, P.sky[2], 0.2 + t * 0.45);
    poly([proj(x1, Y, z1), proj(x2, Y, z2), proj(x2, Y + 1, z2), proj(x1, Y + 1, z1)], col, edge);
  }
  const tk = key3(b);
  const tile = reach.has(tk);
  const top = [proj(X, Y + 1, Z), proj(X + 1, Y + 1, Z), proj(X + 1, Y + 1, Z + 1), proj(X, Y + 1, Z + 1)];
  poly(top, kind === "ghost" ? "rgba(255,255,255,0.4)" : P.block, edge);
  // inner paper edge
  if (kind === "solid") {
    const c = topCentre(b);
    g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 1;
    g.beginPath(); top.forEach(([px, py], i) => { const qx = c[0] + (px - c[0]) * 0.86, qy = c[1] + (py - c[1]) * 0.86; if (i) g.lineTo(qx, qy); else g.moveTo(qx, qy); }); g.closePath(); g.stroke();
  }
  // switch plate
  if (isButton(L, b)) {
    const c = topCentre(b);
    g.fillStyle = sw ? "#7bd3a8" : "#f08a7e";
    g.beginPath(); g.ellipse(c[0], c[1], S * 0.3, S * 0.15, 0, 0, 7); g.fill();
    g.fillStyle = "rgba(255,255,255,0.5)"; g.beginPath(); g.ellipse(c[0], c[1] - S * 0.03, S * 0.17, S * 0.07, 0, 0, 7); g.fill();
  }
  // where you can walk
  if (tile && mode === "play" && snapped() && !walk && tk !== key3(player) && tk !== key3(L.lamp)) {
    const c = topCentre(b), pulse = 0.5 + 0.5 * Math.sin(now / 400 + (X + Z) * 0.7);
    g.fillStyle = `rgba(255,190,90,${0.35 + pulse * 0.3})`;
    g.beginPath(); g.ellipse(c[0], c[1], S * 0.09, S * 0.045, 0, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}

function lamp(now: number) {
  const [x, y] = topCentre(L.lamp);
  const lit = litT > 0, k = lit ? Math.min(1, (now - litT) / 700) : 0;
  if (lit || reach.has(key3(L.lamp))) {
    const rad = S * (lit ? 0.9 + k * 3.5 : 0.7 + 0.1 * Math.sin(now / 300));
    const gl = g.createRadialGradient(x, y - S * 0.95, 0, x, y - S * 0.95, rad);
    gl.addColorStop(0, `rgba(255,211,110,${lit ? 0.85 : 0.35})`); gl.addColorStop(1, "rgba(255,211,110,0)");
    g.fillStyle = gl; g.beginPath(); g.arc(x, y - S * 0.95, rad, 0, 7); g.fill();
  }
  g.fillStyle = "#3a3060"; g.fillRect(x - S * 0.035, y - S * 0.85, S * 0.07, S * 0.85);
  g.beginPath(); g.ellipse(x, y, S * 0.14, S * 0.06, 0, 0, 7); g.fill();
  // lantern box
  g.fillStyle = lit ? "#ffd36e" : "#d9d3e8"; g.strokeStyle = "#3a3060"; g.lineWidth = Math.max(1.5, S * 0.03);
  g.beginPath(); g.moveTo(x - S * 0.13, y - S * 0.85); g.lineTo(x + S * 0.13, y - S * 0.85); g.lineTo(x + S * 0.1, y - S * 1.1); g.lineTo(x - S * 0.1, y - S * 1.1); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#3a3060"; g.beginPath(); g.moveTo(x - S * 0.14, y - S * 1.1); g.lineTo(x + S * 0.14, y - S * 1.1); g.lineTo(x, y - S * 1.22); g.closePath(); g.fill();
}

function lamplighter(px: number, py: number, now: number, moving: boolean) {
  const bob = moving ? Math.abs(Math.sin(now / 60)) * S * 0.05 : Math.sin(now / 500) * S * 0.015;
  const y = py - bob;
  g.fillStyle = "rgba(44,35,80,0.25)"; g.beginPath(); g.ellipse(px, py, S * 0.18, S * 0.08, 0, 0, 7); g.fill();
  // cloak
  g.fillStyle = "#2c2350"; g.beginPath(); g.moveTo(px - S * 0.17, y); g.lineTo(px + S * 0.17, y); g.lineTo(px + S * 0.06, y - S * 0.48); g.lineTo(px - S * 0.06, y - S * 0.48); g.closePath(); g.fill();
  // face
  g.fillStyle = "#fff4e6"; g.beginPath(); g.arc(px, y - S * 0.56, S * 0.11, 0, 7); g.fill();
  // hat
  g.fillStyle = "#f08a7e"; g.beginPath(); g.moveTo(px - S * 0.14, y - S * 0.6); g.lineTo(px + S * 0.14, y - S * 0.6); g.lineTo(px + S * 0.02, y - S * 0.84); g.closePath(); g.fill();
  // little lantern on a pole
  g.strokeStyle = "#2c2350"; g.lineWidth = Math.max(1.2, S * 0.025);
  g.beginPath(); g.moveTo(px + S * 0.1, y - S * 0.3); g.lineTo(px + S * 0.26, y - S * 0.62); g.stroke();
  const gl = g.createRadialGradient(px + S * 0.27, y - S * 0.58, 0, px + S * 0.27, y - S * 0.58, S * 0.3);
  gl.addColorStop(0, "rgba(255,211,110,0.75)"); gl.addColorStop(1, "rgba(255,211,110,0)");
  g.fillStyle = gl; g.beginPath(); g.arc(px + S * 0.27, y - S * 0.58, S * 0.3, 0, 7); g.fill();
  g.fillStyle = "#ffd36e"; g.beginPath(); g.arc(px + S * 0.27, y - S * 0.56, S * 0.055, 0, 7); g.fill();
}

function playerScreen(now: number): [number, number] {
  if (!walk) return topCentre(player);
  const a = topCentre(walk.path[walk.i]), b = topCentre(walk.path[Math.min(walk.i + 1, walk.path.length - 1)]);
  const t = Math.min(1, (now - walk.t0) / SEG);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function frame(now: number) {
  // ease the shown angle toward the target
  if (!drag) { const d = rTarget - theta; theta += Math.abs(d) < 0.002 ? d : d * 0.22; }
  stepWalk(now);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (sky) g.drawImage(sky, 0, 0); else { g.fillStyle = "#2c2350"; g.fillRect(0, 0, cv.width, cv.height); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (mode !== "menu" || !$("start").hidden) {
    const items: Item[] = [];
    const ghostAlpha = (on: boolean) => { const k = ghostT ? Math.min(1, (now - ghostT) / 350) : 1; return on ? k : 1 - k; };
    for (const b of L.blocks) items.push({ d: depthOf(b[0] + 0.5, b[1] + 0.5, b[2] + 0.5), draw: () => cube(b, "solid", 1, now) });
    for (const b of L.ghostB) {
      const a = ghostAlpha(sw === 1);
      items.push({ d: depthOf(b[0] + 0.5, b[1] + 0.5, b[2] + 0.5), draw: () => { if (a > 0.02) cube(b, "solid", a, now); if (a < 0.98) cube(b, "ghost", 0.35 * (1 - a), now); } });
    }
    const ps = playerScreen(now);
    const pt = walk ? walk.path[Math.min(walk.i + ((now - walk.t0) / SEG > 0.5 ? 1 : 0), walk.path.length - 1)] : player;
    items.push({ d: depthOf(L.lamp[0] + 0.5, L.lamp[1] + 1.5, L.lamp[2] + 0.5) + 0.01, draw: () => lamp(now) });
    if (mode !== "menu") items.push({ d: depthOf(pt[0] + 0.5, pt[1] + 1.5, pt[2] + 0.5) + 0.02, draw: () => lamplighter(ps[0], ps[1], now, !!walk) });
    items.sort((a, b) => a.d - b.d);
    for (const it of items) it.draw();
    // sparkles where paths have just lined up
    const st = (now - sparkT) / 900;
    if (st < 1 && sparks.length) for (const [x, y] of sparks) {
      g.save(); g.translate(x, y); g.rotate(st * 2); g.globalAlpha = 1 - st;
      g.fillStyle = "#fff6c9";
      const s = S * (0.18 + st * 0.25);
      g.beginPath(); for (let i = 0; i < 8; i++) { const rr = i % 2 ? s * 0.3 : s; const a = (i / 8) * Math.PI * 2; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.closePath(); g.fill();
      g.restore();
    }
    if (tapMiss && now - tapMiss.t0 < 400) { const k = (now - tapMiss.t0) / 400; g.strokeStyle = `rgba(240,138,126,${1 - k})`; g.lineWidth = 2; g.beginPath(); g.arc(tapMiss.x, tapMiss.y, 10 + k * 16, 0, 7); g.stroke(); }
  }
  requestAnimationFrame(frame);
}

// Which tile is under the finger: the nearest visible top face that contains the point.
function pick(x: number, y: number): V3 | null {
  const v = view(L, sw, r);
  let bestT: V3 | null = null, bd = -1e9;
  for (const t of v.visible.values()) {
    const [X, Y, Z] = t;
    const q = [proj(X, Y + 1, Z), proj(X + 1, Y + 1, Z), proj(X + 1, Y + 1, Z + 1), proj(X, Y + 1, Z + 1)];
    if (inPoly(x, y, q) || Math.hypot(x - topCentre(t)[0], y - topCentre(t)[1]) < S * 0.3) {
      const d = depthOf(X, Y, Z);
      if (d > bd) { bd = d; bestT = t; }
    }
  }
  // the lamp post stands above its tile, so tapping the lamp counts too
  const lc = topCentre(L.lamp);
  if (!bestT && Math.abs(x - lc[0]) < S * 0.25 && y < lc[1] && y > lc[1] - S * 1.25 && v.visible.has(key3(L.lamp))) bestT = L.lamp;
  return bestT;
}
function inPoly(x: number, y: number, p: [number, number][]) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}

// ---------- Input ----------
let drag: { x0: number; th0: number; last: number; lt: number; v: number; moved: boolean } | null = null;
cv.addEventListener("pointerdown", (e) => {
  if (mode !== "play") return;
  cv.setPointerCapture(e.pointerId);
  drag = { x0: e.clientX, th0: theta, last: e.clientX, lt: performance.now(), v: 0, moved: false };
});
cv.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x0;
  if (!drag.moved && Math.abs(dx) > 10 && !walk) { drag.moved = true; hideCoach(); }
  if (drag.moved) {
    const now = performance.now();
    drag.v = (e.clientX - drag.last) / Math.max(1, now - drag.lt); drag.last = e.clientX; drag.lt = now;
    theta = drag.th0 - dx / Math.max(160, Math.min(W, 520) * 0.55);
  }
});
cv.addEventListener("pointerup", (e) => {
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.moved) { tapAt(e.clientX, e.clientY); return; }
  const target = Math.round(theta - d.v * 0.25);
  const steps = target - rTarget;
  if (steps) { r = (((r + steps) % 4) + 4) % 4; turns += Math.abs(steps); rTarget = target; sfx.turn(); paintMeter(); setTimeout(() => refreshReach(true), 230); }
});
cv.addEventListener("pointercancel", () => { drag = null; });

$("btn-left").onclick = () => turnBy(1);
$("btn-right").onclick = () => turnBy(-1);
addEventListener("keydown", (e) => {
  if (e.key === "p" || e.key === "P" || e.key === "Escape") { if (mode === "play") pause(true); else if (mode === "paused") pause(false); return; }
  if (mode !== "play") return;
  if (e.key === "ArrowLeft" || e.key === "q" || e.key === "Q") turnBy(1);
  if (e.key === "ArrowRight" || e.key === "e" || e.key === "E") turnBy(-1);
});

function pause(on: boolean) {
  if (on && mode === "play") { mode = "paused"; $("pause").hidden = false; $("p-line").textContent = `${L.place} · ${turns} turns so far · best is ${L.par}`; }
  else if (!on && mode === "paused") { mode = "play"; $("pause").hidden = true; }
}
$("btn-pause").onclick = () => pause(true);
$("btn-resume").onclick = () => pause(false);
$("btn-reset").onclick = () => load(idx);
$("btn-quit").onclick = () => openAlbum();
$("btn-map").onclick = () => openAlbum();
$("btn-next").onclick = () => { sfx.click(); load(Math.min(idx + 1, levels.length - 1)); };
$("btn-again").onclick = () => { sfx.click(); load(idx); };
$("btn-cards").onclick = () => openAlbum();
$("btn-play").onclick = () => { unlockAudio(); load(unlocked()); };
$("btn-album").onclick = () => { unlockAudio(); openAlbum(); };
$("btn-album-back").onclick = () => { $("album").hidden = true; if (mode === "menu") $("start").hidden = false; else { mode = "play"; } };
addEventListener("blur", () => pause(true));
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(true); });

function openAlbum() {
  mode = "menu";
  for (const id of ["pause", "win", "hud", "dock", "coach", "start"]) $(id).hidden = true;
  const grid = $("album-grid"); grid.innerHTML = "";
  levels.forEach((lv, i) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "card";
    const locked = i > unlocked(); b.disabled = locked;
    const pal = PALS[i % PALS.length];
    b.innerHTML = `<span class="pic" style="background:linear-gradient(180deg,${pal.sky[2]},${pal.sky[1]} 60%,${pal.sky[0]})">${best[i] ? "🏮" : locked ? "🔒" : "✉️"}</span><b>${i + 1}. ${lv.place}</b><small>${best[i] ? "★".repeat(best[i]) + "☆".repeat(3 - best[i]) : locked ? "&nbsp;" : "not yet lit"}</small>`;
    b.onclick = () => { sfx.click(); load(i); };
    grid.appendChild(b);
  });
  $("album-stars").textContent = `★ ${totalStars()} / ${levels.length * 3}`;
  $("album").hidden = false;
}

const mutes = document.querySelectorAll<HTMLButtonElement>(".mute");
const paintMute = () => mutes.forEach((m) => { m.textContent = isMuted() ? "🔇" : "🔊"; m.setAttribute("aria-label", isMuted() ? "Sound off" : "Sound on"); });
mutes.forEach((m) => (m.onclick = () => { unlockAudio(); setMuted(!isMuted()); paintMute(); }));
paintMute();
$("play-note").textContent = Object.keys(best).length ? `· Place ${unlocked() + 1}` : "";

// The start screen shows the first place slowly turning behind the title.
resize();
(function idle() { if (mode === "menu" && !$("start").hidden) { rTarget += 0.0015; } requestAnimationFrame(idle); })();
requestAnimationFrame(frame);

declare global { interface Window { __game: unknown } }
window.__game = {
  get mode() { return mode; }, get turns() { return turns; }, get r() { return r; }, load, turnBy,
  // walk to the lamp using the solver's moves, turning as needed
  async solve() {
    for (let guard = 0; guard < 40 && mode === "play"; guard++) {
      await new Promise((res) => setTimeout(res, 60));
      if (walk || !snapped()) { guard--; continue; }
      const step = plan();
      if (!step) return false;
      if (step.turn) { turnBy(step.turn); await new Promise((res) => setTimeout(res, 450)); continue; }
      walk = { path: step.walk!, i: 0, t0: performance.now() };
      await new Promise((res) => setTimeout(res, SEG * step.walk!.length + 120));
    }
    await new Promise((res) => setTimeout(res, 200));
    return mode === "won";
  },
  tile: (t: V3) => topCentre(t), get lampTile() { return L.lamp; }, get playerTile() { return player; },
};

// Next action from the solver's point of view: walk toward a button/lamp or turn.
function plan(): { turn?: number; walk?: V3[] } | null {
  type S = { p: V3; r: number; sw: number; first: { turn?: number; walk?: V3[] } | null };
  const seen = new Set<string>();
  let frontier: S[] = [{ p: player, r, sw, first: null }];
  for (let depth = 0; depth < 12; depth++) {
    const next: S[] = [];
    // expand walking for free at this depth
    const q = [...frontier];
    while (q.length) {
      const s = q.shift()!;
      const k = `${key3(s.p)}|${s.r}|${s.sw}`;
      if (seen.has(k)) continue; seen.add(k);
      if (key3(s.p) === key3(L.lamp)) return s.first;
      const v = view(L, s.sw, s.r);
      for (const t of v.visible.values()) {
        const p = path(L, s.sw, s.r, s.p, t);
        if (!p || p.length < 2) continue;
        const nsw = isButton(L, t) ? 1 - s.sw : s.sw;
        q.push({ p: t, r: s.r, sw: nsw, first: s.first ?? { walk: p } });
      }
      for (const d of [1, -1]) next.push({ p: s.p, r: (((s.r + d) % 4) + 4) % 4, sw: s.sw, first: s.first ?? { turn: d } });
    }
    frontier = next;
  }
  return null;
}
void solidSet;
