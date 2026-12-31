import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { amplitude, lift, MOTION, shouldMove, startMotion } from "@/lib/map/motion";

const ok = { quality: "full" as const, zoom: 18, hidden: false, reducedMotion: false, idleMs: 0 };

test("the city moves only up close, on full, in a tab on show, for someone there who hasn't asked for stillness", () => {
  expect(shouldMove(ok)).toBe(true);
  expect(shouldMove({ ...ok, quality: "light" })).toBe(false);
  expect(shouldMove({ ...ok, zoom: 16.99 })).toBe(false);
  expect(shouldMove({ ...ok, zoom: 17 })).toBe(true);
  expect(shouldMove({ ...ok, hidden: true })).toBe(false);
  expect(shouldMove({ ...ok, reducedMotion: true })).toBe(false);
  expect(shouldMove({ ...ok, idleMs: 19_999 })).toBe(true);
  expect(shouldMove({ ...ok, idleMs: 20_000 })).toBe(false);
});

test("motion dies down gently: no jerk at either end", () => {
  expect(amplitude(0)).toBe(1);
  expect(amplitude(MOTION.settleMs)).toBe(0);
  expect(amplitude(9_999)).toBe(0);
  expect(amplitude(750)).toBeCloseTo(0.5);
  expect(1 - amplitude(30)).toBeLessThan(0.01);
  expect(amplitude(MOTION.settleMs - 30)).toBeLessThan(0.01);
});

test("an opened landmark rises a metre and is back on its ground after 600 ms", () => {
  expect(lift(0)).toBe(0);
  expect(lift(200)).toBeCloseTo(1);
  expect(Math.max(...Array.from({ length: 60 }, (_, i) => lift(i * 10)))).toBeLessThanOrEqual(1.0001);
  expect(lift(590)).toBeLessThan(0.01); // gently down
  expect(lift(600)).toBe(0);
  expect(lift(60_000)).toBe(0);
});

// A map that draws when asked, on a screen of 60 frames a second, and a page to listen to.
class Page extends EventTarget { hidden = false }
let frame: number, late: number, page: Page, media: EventTarget & { matches: boolean }, frames: number[], zoom: number, draw: (() => void)[];
const map = {
  getZoom: () => zoom,
  on: (_: string, f: () => void) => void draw.push(f),
  off: (_: string, f: () => void) => void (draw = draw.filter((g) => g !== f)),
  triggerRepaint: () => {
    if (pending || page.hidden) return;
    pending = true;
    setTimeout(() => { pending = false; frames.push(performance.now()); draw.forEach((f) => f()); }, frame - (performance.now() % frame) + late);
  },
};
let pending = false;
beforeEach(() => {
  vi.useFakeTimers();
  page = new Page();
  media = Object.assign(new EventTarget(), { matches: false });
  [frame, late, frames, draw, zoom, pending] = [1000 / 60, 0, [], [], 18, false];
  vi.stubGlobal("window", Object.assign(new EventTarget(), { matchMedia: () => media }));
  vi.stubGlobal("document", page);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const drawnIn = (ms: number) => {
  const n = frames.length;
  vi.advanceTimersByTime(ms);
  return frames.length - n;
};
function start(quality: "full" | "light" = "full") {
  const time = { value: 0 }, sway = { value: 0 };
  const stop = startMotion(map as never, quality, time, sway);
  return { time, sway, stop };
}
const touch = () => window.dispatchEvent(new Event("pointermove"));

test("at most 30 frames a second, for 20 seconds after the last touch, then none at all", () => {
  const { time, sway } = start();
  touch();
  expect(drawnIn(5_000)).toBeGreaterThan(100);
  expect(frames.length).toBeLessThanOrEqual(151);
  expect(sway.value).toBe(1);
  touch();
  drawnIn(22_000);
  expect(sway.value).toBe(0);
  const at = time.value;
  expect(drawnIn(3_600_000)).toBe(0);
  expect(time.value).toBe(at);
  touch();
  expect(drawnIn(1_000)).toBeGreaterThan(20);
});

test.each([[60, 0], [60, 5], [75, 3], [144, 2], [1000, 0]])("30 frames a second on a screen of %i, each %i ms in the drawing", (hz, ms) => {
  [frame, late] = [1000 / hz, ms];
  start();
  touch();
  drawnIn(1_000);
  const n = drawnIn(10_000);
  expect(n).toBeGreaterThanOrEqual(298);
  expect(n).toBeLessThanOrEqual(301);
});

test("it comes to rest as quickly on a slow computer", () => {
  const { sway } = start();
  frame = 500;
  touch();
  drawnIn(10_000);
  expect(sway.value).toBe(1);
  drawnIn(12_600);
  expect(sway.value).toBe(0);
  expect(drawnIn(60_000)).toBe(0);
});

test("asking for less motion stops it at once, without a reload", () => {
  const { sway } = start();
  touch();
  drawnIn(3_000);
  media.matches = true;
  media.dispatchEvent(new Event("change"));
  expect(sway.value).toBe(0);
  expect(drawnIn(5_000)).toBeLessThanOrEqual(1); // the one that shows it still
  touch();
  expect(drawnIn(5_000)).toBe(0);
});

test("a hidden tab draws nothing, and moves again when it is back", () => {
  start();
  touch();
  drawnIn(1_000);
  page.hidden = true;
  page.dispatchEvent(new Event("visibilitychange"));
  drawnIn(100);
  expect(vi.getTimerCount()).toBe(0);
  expect(drawnIn(3_600_000)).toBe(0);
  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  expect(drawnIn(1_000)).toBeGreaterThan(20);
});

test("nothing moves on light, from afar, or after it is stopped", () => {
  start("light");
  touch();
  expect(drawnIn(1_000)).toBe(0);
  const { stop } = start();
  zoom = 16;
  touch();
  expect(drawnIn(1_000)).toBe(0);
  zoom = 18;
  touch();
  drawnIn(1_000);
  stop();
  drawnIn(100);
  touch();
  expect(drawnIn(1_000)).toBe(0);
  expect(draw).toEqual([]);
});
