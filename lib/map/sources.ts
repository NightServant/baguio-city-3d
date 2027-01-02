// The map's basemap styles and terrain/DEM setup — shared by MapView and the
// homepage demo map so both draw the same styles and relief.
import type { Map as MapLibreMap, RasterSourceSpecification } from "maplibre-gl";
import { SUN } from "./light";
import { path, tiles } from "./terrainTiles.json";

// Keyless basemap style (OpenFreeMap "Liberty"). No token required.
export const BASEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

// Esri World Imagery: the ground the 3D city stands on (components/map/basemapTheme.ts puts it under Liberty's labels).
// The 3D trees are placed from ESA WorldCover (model/scripts/build_flora.py), credited here because the custom 3D
// layer has no source of its own to carry an attribution.
/** How the photograph is toned, on the ground (basemapTheme.ts) and on the models (imageryAtlas.ts). `low`: what black
 *  becomes, as on film, and on the models' own colours too (finish.ts). */
export const IMAGERY_TONE = {
  day: { low: 0.05, brightness: 1, saturation: 0.06, contrast: 0.12 },
  night: { low: 0.02, brightness: 0.48, saturation: -0.3, contrast: 0.06 }, // dimmed and cooled
};
export const IMAGERY_ID = "esri-world-imagery";
export const IMAGERY_SOURCE = {
  type: "raster",
  tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
  tileSize: 256,
  // 18: Esri has photographs of Baguio to z18 (about 0.6 m a pixel); every z19 tile there is the grey "Map data not yet
  // available" placeholder (probed 2026-10-07 at the cathedral, Burnham, SM and Camp John Hay), so z19+ overzooms z18.
  maxzoom: 18,
  attribution:
    "Imagery © Esri, Maxar, Earthstar Geographics | Land cover © <a href='https://esa-worldcover.org'>ESA WorldCover</a> 2021 (CC BY 4.0)",
} as const satisfies RasterSourceSpecification;
// From zoom 15 (owner 2026-10-07: "reduce the blur and increase the sharpness"): the same tiles declared at 128 px, so
// MapLibre asks two zooms finer than the view (z17 at map zoom 15, the z18 photographs from 16 up) and draws two image
// pixels to a screen pixel. Below 15 the 256 px source keeps the bytes down.
export const IMAGERY_HD_ID = "esri-world-imagery-hd";
export const IMAGERY_HD_MINZOOM = 15;
export const IMAGERY_HD_SOURCE = { ...IMAGERY_SOURCE, tileSize: 128 } as const satisfies RasterSourceSpecification;

export const DEM_SOURCE = "terrain-dem";

/** Drawn taller than life so slopes read on screen. The terrain API reports this value. */
export const TERRAIN_EXAGGERATION = 1.35;

/** Squares along a ground tile's side. */
export const GROUND_GRID = 64;

/** Our lighter copy of an AWS terrain tile (model/scripts/build_terrain.py), or null where we have none. */
export function ownTerrain(url: string): string | null {
  const [, z, x, y] = (/\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png$/.exec(url) ?? []).map(Number);
  const box = (tiles as Record<string, number[]>)[z];
  return box && x >= box[0] && y >= box[1] && x <= box[2] && y <= box[3] ? `${path}/${z}/${x}/${y}.webp` : null;
}

export function applyTerrain(m: MapLibreMap, exaggeration = TERRAIN_EXAGGERATION) {
  if (!m.getSource(DEM_SOURCE)) {
    m.setTransformRequest((url) => {
      const own = ownTerrain(url);
      return own ? { url: location.origin + own } : undefined;
    });
    // AWS Open Data Terrain Tiles (Terrarium encoding) — free, keyless.
    m.addSource(DEM_SOURCE, {
      type: "raster-dem",
      tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
      encoding: "terrarium",
      tileSize: 256,
      // 14, not the 15 the tiles go to: the OpenFreeMap vector tiles stop at
      // 14, and a DEM deeper than the basemap makes MapLibre warn "cannot
      // calculate elevation if elevation maxzoom > source.maxzoom". The
      // underlying DEM is ~30 m, so z14 already holds all its detail.
      maxzoom: 14,
      attribution:
        "Terrain © <a href='https://github.com/tilezen/joerd/blob/master/docs/attribution.md'>Mapzen / Tilezen</a>, AWS Open Data",
    });
  }
  m.setTerrain({ source: DEM_SOURCE, exaggeration });
  // MapLibre draws every ground tile as 128 x 128 squares, over a million triangles in a street view: more than all our
  // models, and finer than the heights it has. Its own setting isn't public, hence the check (e2e ground-fit watches it).
  const ground = (m as unknown as { terrain?: { meshSize?: number } }).terrain;
  if (ground?.meshSize === 128) ground.meshSize = GROUND_GRID;
  applySky(m);
}

/** The sky and haze by theme; the models' own haze reads the same numbers (components/map/layers/finish.ts). */
export const SKY = {
  day: { sky: "#6E9FD4", horizon: "#D6E4F1", fog: "#C8D8E8", sunlit: { horizon: "#F2E8D5", fog: "#E4DBCB" } },
  night: { sky: "#0B1424", horizon: "#26344A", fog: "#1B2534" },
  skyHorizonBlend: 0.7,
  horizonFogBlend: 0.6,
  fogGroundBlend: 0.25,
} as const;

const HAZE_STEPS = 12;
/** The haze looking along `bearing`: by day it warms toward the sun, in steps too small to see, so a turning map rarely
 *  sets its sky anew. */
export function hazeColours(night: boolean, bearing: number) {
  if (night) return { fog: SKY.night.fog, horizon: SKY.night.horizon };
  const toward = Math.max(0, Math.cos(((bearing - SUN.azimuthDeg) * Math.PI) / 180)) ** 2;
  const warm = Math.round(toward * HAZE_STEPS) / HAZE_STEPS;
  const mix = (a: string, b: string) =>
    `#${[1, 3, 5].map((i) => { const [x, y] = [a, b].map((c) => parseInt(c.slice(i, i + 2), 16)); return Math.round(x + (y - x) * warm).toString(16).padStart(2, "0"); }).join("")}`.toUpperCase();
  return { fog: mix(SKY.day.fog, SKY.day.sunlit.fog), horizon: mix(SKY.day.horizon, SKY.day.sunlit.horizon) };
}

/**
 * A clear-day atmosphere like Google Earth's (owner 2026-10-07): blue sky, pale haze toward the horizon, a light blue
 * fog over distant ground; a deep blue night. Reads data-theme on <html>, so MapView calls it again when the theme
 * toggles.
 */
export function applySky(m: MapLibreMap) {
  const night = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
  const c = hazeColours(night, m.getBearing());
  try {
    m.setSky({
      "sky-color": (night ? SKY.night : SKY.day).sky,
      "horizon-color": c.horizon,
      "fog-color": c.fog,
      "sky-horizon-blend": SKY.skyHorizonBlend,
      "horizon-fog-blend": SKY.horizonFogBlend,
      "fog-ground-blend": SKY.fogGroundBlend,
    });
  } catch {
    /* older MapLibre without setSky — atmosphere is optional */
  }
}
