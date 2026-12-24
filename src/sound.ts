import { hapticise } from "./fx";
import { store } from "./store";

// Small synthesised blips. Nothing plays until the player has tapped once.
let ac: AudioContext | null = null;
let muted = store.get("muted", false);

export function unlockAudio() {
  if (ac) { if (ac.state === "suspended") void ac.resume(); return; }
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ac = new Ctor();
  } catch { ac = null; }
}
export const isMuted = () => muted;
export function setMuted(m: boolean) { muted = m; store.set("muted", m); }

function tone(freq: number, dur: number, type: OscillatorType = "sine", vol = 0.08, delay = 0, slide?: number) {
  if (!ac || muted) return;
  const t = ac.currentTime + Math.max(0, delay);
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sfx = {
  click() { tone(700, 0.04, "triangle", 0.035); },
  turn() { tone(330, 0.09, "sine", 0.04, 0, 520); tone(1250, 0.025, "square", 0.008, 0.08); },
  step() { tone(900 + Math.random() * 200, 0.03, "triangle", 0.018); },
  join() { tone(784, 0.18, "sine", 0.035); tone(1175, 0.22, "sine", 0.03, 0.06); },
  press() { tone(180, 0.1, "square", 0.03); tone(360, 0.12, "triangle", 0.03, 0.06); },
  nope() { tone(220, 0.14, "triangle", 0.04); tone(185, 0.16, "triangle", 0.035, 0.08); },
  lit() { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, "sine", 0.055, i * 0.1)); },
};
hapticise(sfx as unknown as Record<string, unknown>);
