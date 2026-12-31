// How much the 3D map draws: "full" on a computer with a real graphics chip, "light" on everything weaker. Phones draw no
// 3D at all (flat.ts). ?quality=light or ?quality=full overrides it, for tests and for comparing.
export type Quality = "light" | "full";

export function pickQuality(d: { override: string | null; coarse: boolean; cores: number; memoryGb?: number; softwareGl: boolean }): Quality {
  if (d.override === "light" || d.override === "full") return d.override;
  return d.coarse || d.softwareGl || d.cores <= 4 || (d.memoryGb ?? 8) <= 4 ? "light" : "full";
}

function softwareGl(): boolean {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return true;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext(); // browsers allow a page only so many
  return /swiftshader|llvmpipe|software|basic render/i.test(name);
}

let picked: Quality | null = null;
/** This visitor's quality, decided once per page load. Browser only. */
export function mapQuality(): Quality {
  return (picked ??= pickQuality({
    override: new URLSearchParams(window.location.search).get("quality"),
    coarse: window.matchMedia("(pointer: coarse)").matches,
    cores: navigator.hardwareConcurrency || 4,
    memoryGb: (navigator as { deviceMemory?: number }).deviceMemory, // Chrome only
    softwareGl: softwareGl(),
  }));
}
