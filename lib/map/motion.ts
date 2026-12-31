// When the city moves: trees, water and flags, up close on full, while someone is there (the shaders say how). MapLibre
// draws a frame only when something changes, and each one draws everything, so a map left alone must go back to drawing none.
import type { Map as MapLibreMap } from "maplibre-gl";
import type { Quality } from "./quality";

export const MOTION = { minZoom: 17, idleMs: 20_000, fps: 30, settleMs: 1_500 };

export function shouldMove(s: { quality: Quality; zoom: number; hidden: boolean; reducedMotion: boolean; idleMs: number }): boolean {
  return s.quality === "full" && s.zoom >= MOTION.minZoom && !s.hidden && !s.reducedMotion && s.idleMs < MOTION.idleMs;
}

/** How strongly things move, `ms` into coming to rest: 1 at first, 0 from settleMs on. */
export function amplitude(ms: number): number {
  const t = 1 - Math.min(ms / MOTION.settleMs, 1);
  return t * t * (3 - 2 * t);
}

export const LIFT_MS = 600;
/** How high an opened landmark stands above its place, metres, `ms` after it was opened: quickly up to one, gently down. */
export function lift(ms: number): number {
  const t = Math.min(ms / LIFT_MS, 1);
  return 6.75 * t * (1 - t) ** 2;
}

const TOUCHES = ["pointermove", "pointerdown", "wheel", "keydown"];

/** Runs the shaders' clock (`time`, seconds spent moving) and strength (`sway`, 0 to 1). Returns stop. */
export function startMotion(map: MapLibreMap, quality: Quality, time: { value: number }, sway: { value: number }): () => void {
  if (quality !== "full") return () => {};
  const less = window.matchMedia("(prefers-reduced-motion: reduce)");
  const every = 1000 / MOTION.fps;
  let touched = performance.now(), before = touched, due = 0;
  let settling = MOTION.settleMs; // how far into coming to rest
  let timer: ReturnType<typeof setTimeout> | undefined;

  const moving = () =>
    shouldMove({ quality, zoom: map.getZoom(), hidden: document.hidden, reducedMotion: less.matches, idleMs: performance.now() - touched });
  const drawn = () => {
    const now = performance.now(), rested = timer === undefined, ms = rested ? 0 : now - before, shown = sway.value, on = moving(); // no time passes at rest
    before = now;
    settling = Math.min(Math.max(settling + (on ? -ms : ms), 0), MOTION.settleMs);
    sway.value = amplitude(settling);
    time.value += (ms / 1000) * sway.value;
    clearTimeout(timer);
    // each frame is due a thirtieth of a second after the last was, not after it was drawn: whatever the screen's own rate,
    // that makes 30. A slow computer still gets half of that to itself. The last frame shows everything at rest.
    due = rested || now < due ? now + every : Math.max(due + every, now + every / 2);
    timer = on || shown > 0 ? setTimeout(() => map.triggerRepaint(), due - now) : undefined;
  };
  const wake = () => {
    touched = performance.now();
    if (timer === undefined && moving()) map.triggerRepaint();
  };
  const still = () => {
    if (!less.matches) return wake();
    settling = MOTION.settleMs;
    sway.value = 0;
    map.triggerRepaint();
  };
  const seen = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!document.hidden) wake();
  };

  map.on("render", drawn);
  for (const e of TOUCHES) window.addEventListener(e, wake, { passive: true });
  less.addEventListener("change", still);
  document.addEventListener("visibilitychange", seen);
  return () => {
    clearTimeout(timer);
    sway.value = 0;
    map.off("render", drawn);
    for (const e of TOUCHES) window.removeEventListener(e, wake);
    less.removeEventListener("change", still);
    document.removeEventListener("visibilitychange", seen);
  };
}
