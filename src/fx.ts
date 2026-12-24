// Small touches that make every tap feel answered: a ripple where you touch, and a tiny buzz on phones.
export function buzz(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* not allowed here */ }
}

const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

document.addEventListener("pointerdown", (e) => {
  const b = (e.target as Element | null)?.closest?.("button") as HTMLButtonElement | null;
  if (!b || b.disabled) return;
  buzz(6);
  if (reduce) return;
  if (getComputedStyle(b).position === "static") b.style.position = "relative";
  const r = b.getBoundingClientRect();
  const wrap = document.createElement("span");
  wrap.className = "fx-wrap";
  const dot = document.createElement("span");
  const d = Math.max(r.width, r.height) * 2.2;
  dot.className = "fx-rip";
  dot.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  wrap.appendChild(dot);
  b.appendChild(wrap);
  setTimeout(() => wrap.remove(), 520);
}, { passive: true });

// Give the game's own sounds a matching feel on phones.
export function hapticise(sfx: Record<string, unknown>) {
  for (const k of Object.keys(sfx)) {
    const f = sfx[k];
    if (typeof f !== "function") continue;
    const big = /win|solve|clear|complete|level|best|star|perfect|record|finish|done|bloom|cheer|fanfare/i.test(k);
    const bad = /lose|over|crash|fail|splash|miss|fall|wrong|break|die|dead|hurt|topple|sink|bump/i.test(k);
    const small = /catch|score|place|pop|burst|land|hit|eat|bounce|chime|turn|rotate|drop|snap|lock|line|combo|coin|point|fill|step|move|slide/i.test(k);
    const p = big ? [18, 40, 28] : bad ? [50, 30, 50] : small ? 10 : 0;
    if (!p) continue;
    sfx[k] = (...a: unknown[]) => { buzz(p); return (f as (...x: unknown[]) => unknown)(...a); };
  }
}
