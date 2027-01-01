// How much the 3D map draws: "full" on a computer with a real graphics chip, "light" on everything weaker. Phones draw no
// 3D at all (flat.ts). ?quality=light or ?quality=full overrides it, for tests and for comparing.
export type Quality = "light" | "full";

/** Graphics built into a laptop's processor: several times slower than a card, or than Apple's own chips. */
export const weakChip = (name: string) =>
  /intel(?!.*\barc\b)|radeon(\(tm\))? (graphics|(rx )?vega \d{1,2} graphics|\d{3}m\b)|\b(mali|powervr)\b/i.test(name);

export function pickQuality(d: { override: string | null; coarse: boolean; cores: number; memoryGb?: number; softwareGl: boolean; weakChip: boolean }): Quality {
  if (d.override === "light" || d.override === "full") return d.override;
  return d.coarse || d.softwareGl || d.weakChip || d.cores <= 4 || (d.memoryGb ?? 8) <= 4 ? "light" : "full";
}

/** What a computer that can't keep up (pace.ts) steps down through: the scene, and at most how many pixels a point. */
export const STEPS: { quality: Quality; ratio: number }[] = [
  { quality: "full", ratio: 2 }, { quality: "light", ratio: 1.25 }, { quality: "light", ratio: 1 }, { quality: "light", ratio: 0.75 },
];
/** The next step that draws less on a screen of `dpr` pixels a point, or null at the last. */
export function nextStep(step: number, dpr: number): number | null {
  const draws = (s: number) => `${STEPS[s].quality} ${Math.min(dpr, STEPS[s].ratio)}`;
  for (let s = step + 1; s < STEPS.length; s++) if (draws(s) !== draws(step)) return s;
  return null;
}

function chipName(): string | null {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return null;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext(); // browsers allow a page only so many
  return name;
}

const KEY = "map-step"; // kept for the visit, so the next page with a map starts where this one ended up
const override = () => new URLSearchParams(window.location.search).get("quality");
let step: number | null = null;
function currentStep(): number {
  if (step !== null) return step;
  const chip = chipName();
  const first = pickQuality({
    override: override(),
    coarse: window.matchMedia("(pointer: coarse)").matches,
    cores: navigator.hardwareConcurrency || 4,
    memoryGb: (navigator as { deviceMemory?: number }).deviceMemory, // Chrome only
    softwareGl: chip === null || /swiftshader|llvmpipe|software|basic render/i.test(chip),
    weakChip: weakChip(chip ?? ""),
  }) === "full" ? 0 : 1;
  let kept = 0;
  try {
    kept = override() ? 0 : Number(sessionStorage.getItem(KEY)) || 0;
  } catch {} // storage switched off
  return (step = Math.min(Math.max(first, kept), STEPS.length - 1));
}

/** This visitor's quality. Browser only. */
export const mapQuality = (): Quality => STEPS[currentStep()].quality;
/** Canvas pixels to a point, for this screen and computer. */
export const mapPixelRatio = () => Math.min(window.devicePixelRatio, STEPS[currentStep()].ratio);
/** Whether the canvas smooths its edges: on full, and only where a pixel is large enough to see. On a sharp screen it took
 * 30% of a frame by day and 39% by night (measured 2027-01-01, Apple M4 at 2 pixels a point). */
export const smoothsEdges = (quality: Quality, dpr: number) => quality === "full" && dpr < 1.5;
let smooth: boolean | null = null;
/** Decided once: the canvas keeps what it was made with. */
export const mapSmooth = () => (smooth ??= smoothsEdges(mapQuality(), window.devicePixelRatio));
/** One step down. False when there is none left, or when the address asks for a quality. */
export function stepDown(): boolean {
  const next = override() ? null : nextStep(currentStep(), window.devicePixelRatio);
  if (next === null) return false;
  step = next;
  try {
    sessionStorage.setItem(KEY, String(next));
  } catch {}
  return true;
}
