// Whether this computer keeps up with the map, judged while someone moves it. The graphics chip's name says little (Brave
// makes one up), so a laptop that turns out slow steps down to a lighter scene (quality.ts) at the end of a movement.
import type { Map as MapLibreMap } from "maplibre-gl";

export const PACE = { watchMs: 1_500, slowMs: 25 }; // enough movement to judge by; slower than 40 frames a second. ESTIMATES

export function createPace() {
  let gaps: number[] = [];
  return {
    add(ms: number) {
      if (ms < 1_000) gaps.push(ms); // longer: the page was hidden
    },
    /** Null until there is enough to judge by; each answer starts the watch again. The median: loading pauses a few frames, not most. */
    slow(): boolean | null {
      if (gaps.reduce((a, b) => a + b, 0) < PACE.watchMs) return null;
      const median = gaps.sort((a, b) => a - b)[gaps.length >> 1];
      gaps = [];
      return median > PACE.slowMs;
    },
  };
}

/** Watches the map's movements; `onSlow` runs at rest, after one that was slow. Returns stop. */
export function watchPace(map: MapLibreMap, onSlow: () => void): () => void {
  const pace = createPace();
  let frame = 0, last = 0;
  const tick = (now: number) => {
    if (last) pace.add(now - last);
    last = now;
    frame = requestAnimationFrame(tick);
  };
  const start = () => {
    cancelAnimationFrame(frame);
    last = 0;
    frame = requestAnimationFrame(tick);
  };
  const end = () => {
    cancelAnimationFrame(frame);
    if (pace.slow()) onSlow();
  };
  map.on("movestart", start);
  map.on("moveend", end);
  return () => {
    cancelAnimationFrame(frame);
    map.off("movestart", start);
    map.off("moveend", end);
  };
}
