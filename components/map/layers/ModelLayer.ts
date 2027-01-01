"use client";

// Landmark meshes, the city's building massing tiles, its roads and its trees, drawn with three.js inside MapLibre's GL
// context (contract C5). Nothing 3D loads before the map's first idle; a landmark loads when its sheet
// opens or when it is in view at zoom >= 15 (contract C3); massing tiles load by view, near detail at
// zoom >= 15 and far detail below (M5); road and flora tiles load at zoom >= 15. Everything stands in one scene, in metres
// around the city centre (lib/map/modelTransform.ts); what shares a material is drawn in one call (lib/map/batch.ts).
import { useEffect } from "react";
import type { CustomLayerInterface, Map as MapLibreMap } from "maplibre-gl";
import type { BufferGeometry, Camera, DirectionalLight, Group, HemisphereLight, InstancedMesh, Material, Matrix4, Mesh, MeshStandardMaterial, Scene, Texture, WebGLRenderer } from "three";
import { Batch } from "@/lib/map/batch";
import { glbIn, readGlb, type Part, type PartMaterial } from "@/lib/map/glb";
import { landmarksInReach } from "@/lib/map/landmarks";
import { pictureArea } from "@/lib/map/shadow";
import { cameraReach, seesBuildings, seesDetail } from "@/lib/map/lod";
import { lift, LIFT_MS, startMotion } from "@/lib/map/motion";
import { watchPace } from "@/lib/map/pace";
import { mapPixelRatio, mapQuality, stepDown } from "@/lib/map/quality";
import { DAY, linear, NIGHT, rimDirection, srgbToLinear, SUN, toModel } from "@/lib/map/light";
import { originMatrix, sceneMatrix, scenePoint } from "@/lib/map/modelTransform";
import { useMapStore } from "@/stores/useMapStore";
import { choosePhoto } from "../basemapTheme";
import { finishMaterial, placeEye, placeHaze, placeMarks } from "./finish";
import { createGlow } from "./glow";
import { Lamps, lampsIn } from "./lamps";
import { hold, letGo, placed, stacked } from "./pictureStack";
import { litKind, litPicture, opened, placeOpened, weathered, type Box } from "./landmarkPaint";
import { leafMaterial, placeLeaves } from "./leaves";
import { NIGHT_PARS, placeNight, withNight } from "./night";
import { IMAGERY_APPLY, IMAGERY_PARS, imageryGround, isGroundMaterial, isRoof, photographed, placeImagery, setMaxAnisotropy, updateAtlas, withImageryUniforms } from "./imageryAtlas";
import { NOISE_PARS, withNoise } from "./surfaceNoise";
import { water } from "./water";
import { flag, wind } from "./wind";
import { KIT_REACH, partCopies, type PartsIndex, type RecordTile } from "./kit";
import { createShadowLayer, SHADOW_LAYER_ID } from "./ShadowLayer";
import { CASTS, darken, ShadowPicture, withShade, withWallLight } from "./shadowPicture";
import { isTornDown } from "./teardown";

const LAYER_ID = "model-3d";
const INDEX_URL = "/models/landmarks/index.json";
const TILE_INDEX_URL = "/models/buildings/index.json";
const ROAD_INDEX_URL = "/models/roads/index.json"; // the city's roads (build_roads.py), near zoom only
// Road tiles within this of the map centre (ESTIMATE; session bytes, C6): a pitched view reaches the horizon, and past it
// a sidewalk is under a pixel while the basemap's own road lines carry on.
const ROAD_REACH_M = 900;
const FLORA_INDEX_URL = "/models/flora/index.json"; // trees, shrubs and rocks (build_flora.py), near zoom only
// Flora detail by distance from the camera's ground point: a tree has every clump of leaves within closeM, fewer and larger
// ones within midM, a handful beyond; no people, shrubs or rocks past FLORA_NEAR_M, half of the trees past FLORA_THIN_M;
// nothing past FLORA_REACH_M from the map centre (triangle budget, C6).
const FLORA_DETAIL = { full: { closeM: 150, midM: 450 }, light: { closeM: 0, midM: 260 } };
const FLORA_NEAR_M = 450;
const FLORA_THIN_M = 900;
const FLORA_REACH_M = 1_400;
const NEAR_ZOOM = 15;
const LANDMARK_PAD_DEG = 0.004; // about 450 m
const FAR_REACH_M = 1_700;
// The basemap's own extruded buildings: hidden once the massing tiles draw, so no building is drawn twice.
const BASEMAP_BUILDINGS = "building-3d";

interface LandmarkEntry { slug: string; lng: number; lat: number; url: string; rotationDeg: number; altitudeM: number }
interface TileEntry { id: string; anchor: [number, number]; bbox: [number, number, number, number]; url: string; far?: string } // far: the pack with its far version and the place in it (build_roads.py ship_far)
interface TileIndex { near: TileEntry[]; far: TileEntry[] }
// build_flora.py: tiles are [x, y, count, lowest ground, file] at zoom z; species are [archetype, r, g, b] (sRGB)
interface FloraIndex {
  z: number;
  archetypes: string;
  meshes: string[];
  ref: number[];
  species: [number, number, number, number][];
  tiles: [number, number, number, number, string][];
  far: number; // archetypes before this index are trees, with _mid and _lod versions; the rest (people, shrubs, rocks) draw near only
}

type Kit = typeof import("@/lib/map/threeKit");
let kit: Promise<Kit> | null = null;
const loadKit = () => (kit ??= import("@/lib/map/threeKit"));

// Session caches survive style swaps (the layer itself is re-added on every styleGeneration).
let index: Promise<LandmarkEntry[]> | null = null;
const loadIndex = () =>
  (index ??= fetch(INDEX_URL)
    .then((r) => (r.ok ? r.json() : { landmarks: [] }))
    .then((j: { landmarks: LandmarkEntry[] }) => j.landmarks)
    .catch(() => []));
let tileIndex: Promise<TileIndex> | null = null;
const loadTileIndex = (): Promise<TileIndex> =>
  (tileIndex ??= fetch(TILE_INDEX_URL)
    .then((r) => (r.ok ? r.json() : { near: [], far: [] }))
    .catch(() => ({ near: [], far: [] })));
let roadIndex: Promise<TileEntry[]> | null = null;
const loadRoadIndex = () =>
  (roadIndex ??= fetch(ROAD_INDEX_URL)
    .then((r) => (r.ok ? r.json() : { tiles: [] }))
    .then((j: { tiles: TileEntry[] }) => j.tiles)
    .catch(() => []));

let floraIndex: Promise<FloraIndex | null> | null = null;
const loadFloraIndex = () =>
  (floraIndex ??= fetch(FLORA_INDEX_URL)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null));
const recordFiles = new Map<string, Promise<Uint8Array | null>>();
const loadRecords = (url: string) => {
  let p = recordFiles.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((b) => (b ? new Uint8Array(b) : null))
      .catch(() => null);
    recordFiles.set(url, p);
  }
  return p;
};
let partsIndex: Promise<PartsIndex | null> | null = null;
const loadPartsIndex = () =>
  (partsIndex ??= fetch("/models/kit/index.json")
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null));
type Copies = { geo: Map<string, BufferGeometry>; mat: MeshStandardMaterial };
let partsKit: Promise<Copies | null> | null = null;
let floraKit: Promise<(Copies & { leaves: MeshStandardMaterial }) | null> | null = null;

// One material for people, rocks and house parts: vertex colours whose alpha marks what the copy's own colour tints
// (model/blender/flora.py). The trees have their own (leaves.ts).
function floraMaterial(k: Kit) {
  const m = new k.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
      "#include <color_vertex>",
      `#include <color_vertex>
#if defined( USE_INSTANCING_COLOR ) && defined( USE_COLOR_ALPHA )
      vColor.rgb = color.rgb * mix(vec3(1.0), instanceColor.rgb, step(0.5, color.a));
#endif`,
    );
    sh.fragmentShader = sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n  diffuseColor.a = 1.0;");
  };
  m.customProgramCacheKey = () => "flora";
  finishMaterial(m);
  return m;
}

const mercX = (lng: number) => (lng + 180) / 360;
const mercY = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
const EARTH_M = 40_075_016.686;

// Road surfaces (owner 2026-10-07: "restore the asphalt texture ... with proper markings"; 2026-10-08: sidewalks with
// "richer textures"): CC0 photo scans from Poly Haven (model/scripts/fetch_road_textures.py), tiled in world space at
// their real size, divided by their mean so each surface keeps its own colour and gains the scan's grain; a slow second
// sample breaks up the repeat.
type SurfaceName = "asphalt" | "pavers" | "hex" | "brick" | "concrete";
const SURFACES: SurfaceName[] = ["asphalt", "pavers", "hex", "brick", "concrete"];
const surfaceUniforms = Object.fromEntries(SURFACES.flatMap((n) => [
  [`uTex_${n}`, { value: null as unknown }],
  [`uTexMean_${n}`, { value: [1, 1, 1] }],
  [`uTexM_${n}`, { value: 1 }],
])) as Record<string, { value: unknown }>;
const surfacesOn = { value: 0 };
let surfaceLoad: Promise<void> | null = null;
function loadSurfaces(k: Kit, repaint: () => void) {
  surfaceLoad ??= fetch("/models/textures/index.json")
    .then((r) => (r.ok ? r.json() : null))
    .then(async (idx: Record<SurfaceName, { url: string; metres: number; mean: number[] }> | null) => {
      if (!idx) return;
      await Promise.all(SURFACES.map(async (n) => {
        const img = new Image();
        img.src = idx[n].url;
        await img.decode();
        const t = new k.CanvasTexture(img);
        t.colorSpace = k.SRGBColorSpace;
        t.wrapS = t.wrapT = k.RepeatWrapping;
        t.anisotropy = 8;
        t.needsUpdate = true;
        surfaceUniforms[`uTex_${n}`].value = t;
        surfaceUniforms[`uTexMean_${n}`].value = idx[n].mean;
        surfaceUniforms[`uTexM_${n}`].value = idx[n].metres;
      }));
      surfacesOn.value = 1;
      repaint();
    })
    .catch(() => {});
  return surfaceLoad;
}
const SURFACE_PARS = `
uniform float uSurfOn;
${SURFACES.map((n) => `uniform sampler2D uTex_${n};\nuniform vec3 uTexMean_${n};\nuniform float uTexM_${n};`).join("\n")}
vec3 surf(sampler2D t, vec3 mean, float m, vec2 p) {
  if (uSurfOn < 0.5) return vec3(1.0);
  vec3 a = texture2D(t, p / m).rgb / mean;
  float slow = dot(texture2D(t, p / (m * 13.7) + 0.37).rgb / mean, vec3(0.3333));
  return a * mix(0.88, 1.12, clamp(slow * 0.5, 0.0, 1.0));
}
`;
const SURF = (n: SurfaceName, p: string) => `surf(uTex_${n}, uTexMean_${n}, uTexM_${n}, ${p})`;
const isColour = (rgb: [number, number, number]) => `step(distance(vColor.rgb, vec3(${linear(...rgb)})), 0.02)`;
function withSurfaces(sh: { uniforms: Record<string, unknown> }) {
  Object.assign(sh.uniforms, surfaceUniforms, { uSurfOn: surfacesOn });
}

// Road tiles (build_roads.py) take the scans by vertex colour: every carriageway, asphalt or OSM's concrete, in Session
// Road's asphalt colour (owner 2026-10-07: "use texture of session to City-Wide Roads"), the walkways in its pavers, and
// the sidewalks (owner 2026-10-08) in hexagonal pavers, red brick or concrete, kerbs in concrete, each in its own colour.
// Markings, poles, lamps, signs, trails, walls and the islands' planting keep their colours. Each triangle is one colour,
// so a 2x2 pixel quad never splits between branches and the samples' derivatives stay sound.
const ROAD_RGB: [number, number, number] = [74, 74, 76]; // on screen in daylight: 88, as the owner approved it
const PAVER_RGB: [number, number, number] = [168, 163, 153];
const OWN_COLOUR = "vColor.rgb";
const ROAD_SURFACES: [SurfaceName, [number, number, number][], string][] = [
  ["asphalt", [[66, 66, 68], [150, 150, 146]], `vec3(${linear(...ROAD_RGB)}) * repaired(p)`], // ASPHALT, CONCRETE
  ["pavers", [[188, 184, 174], [176, 160, 144], [170, 166, 156]], `vec3(${linear(...PAVER_RGB)})`], // PAVING, SETTS, STEP_STONE
  ["hex", [[178, 170, 156]], OWN_COLOUR], // HEX
  ["brick", [[156, 92, 72]], OWN_COLOUR], // BRICK
  ["concrete", [[176, 174, 166], [204, 202, 196]], OWN_COLOUR], // CONC, KERB
];
// Pavements are lit as level ground (the scene's up, not each draped triangle's tilt): flat-shaded 10 m triangles on a
// slope each caught the sun differently and the road looked shattered (owner 2026-10-07).
const UP_VERTEX = (vs: string) =>
  vs
    .replace("#include <common>", "#include <common>\nvarying vec3 vUpV;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvUpV = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));");
const UP_NORMAL = (weight: string) => `#include <normal_fragment_begin>\n  normal = normalize(mix(normal, normalize(vUpV), ${weight}));`;
// Asphalt's repairs: patches of about 8 m, one in six a little darker or lighter.
const REPAIRS = `
float repaired(vec2 p) {
  float n = noiseAt(p, 64.0).b;
  return 1.0 + 0.08 * (step(11.0 / 12.0, n) - step(n, 1.0 / 12.0));
}`;
// After dark the lamps' heads shine, and one lens of each traffic signal: red, green, or now and then amber (build_roads.py
// LAMP and SIGNALS). The strong first number is what the tone curve needs to show a lamp as #FFD9A0.
const LAMPS = `if (uNight > 0.0) {
            float turn = fract(sin(dot(floor(vPosM.xz / 8.0), vec2(127.1, 311.7))) * 43758.5453);
            float lens = turn < 0.45 ? ${isColour([228, 40, 36])} : turn < 0.9 ? ${isColour([40, 196, 90])} : ${isColour([244, 170, 30])};
            totalEmissiveRadiance += uNight * (${isColour([252, 240, 200])} * vec3(4.9, 0.5, 0.1) + lens * vColor.rgb * 2.0);
          }`;
function roadMaterial(m: MeshStandardMaterial, k: Kit) {
  m.flatShading = true;
  m.onBeforeCompile = (sh) => {
    withSurfaces(sh);
    withNoise(k, sh);
    withShade(sh);
    withNight(sh);
    // paint wins its few centimetres over the asphalt at any distance: a small depth bias toward the camera
    sh.vertexShader = UP_VERTEX(sh.vertexShader).replace(
      "#include <project_vertex>",
      `#include <project_vertex>
#ifdef USE_COLOR_ALPHA
      gl_Position.z -= max(step(distance(color.rgb, vec3(${linear(232, 232, 226)})), 0.02),
                           step(distance(color.rgb, vec3(${linear(242, 186, 32)})), 0.02)) * 4e-5 * gl_Position.w;
#endif`,
    );
    const branches = ROAD_SURFACES.map(([n, keys, rgb]) =>
      `if (${keys.map((k) => `${isColour(k)} > 0.5`).join(" || ")}) diffuseColor.rgb = ${rgb} * ${SURF(n, "p")};`).join("\n          else ");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vUpV;\n${SURFACE_PARS}${NOISE_PARS}${NIGHT_PARS}${REPAIRS}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float pave = 1.0;
#ifdef USE_COLOR_ALPHA
        {
          vec2 p = vPosM.xz; // one scene: neighbouring tiles lay the scans seamlessly
          ${branches}
          else pave = max(${isColour([232, 232, 226])}, max(${isColour([242, 186, 32])}, max(${isColour([84, 104, 60])}, ${isColour([214, 170, 48])})));
          ${LAMPS}
        }
#endif`,
      )
      .replace("#include <normal_fragment_begin>", UP_NORMAL("pave"));
  };
  m.customProgramCacheKey = () => "road-surfaces";
  m.needsUpdate = true;
}

// Massing detail drawn per pixel (model/scripts/build_massing.py): a vertex's RGB is its building's roof colour, and
// its alpha packs the wall colour (index x 64) and the floor's height modulo a storey (6 bits). Walls get a window per
// 3.4 m bay and 3.2 m storey, rows level from the floor; pitched roofs get corrugation ribs; both fade to their average
// colour where a bay or rib is smaller than a pixel. Flat shading comes from the position's screen derivatives.
const UP_PER_SOUTH_M = Math.tan((16.4023 * Math.PI) / 180) / 6371008.8; // modelTransform's vertical scale at ORIGIN, per metre
const WALLS = ["#d6ccb6", "#c4c4be", "#e0d6aa", "#e8e4dc"]; // build_massing.WALLS (sRGB)
// The ground's colour on the lowest storey, green by a lawn and grey by a road: from the city-wide photograph, whose pixels
// are 9 m wide, as light that comes off the ground is soft.
const BOUNCED = `
  if (gHigh < 9.0) {
    vec4 by = imagerySample(uImg2, uImgXf2, vPosM.xz + normal.xz * 5.0);
    vec3 tint = mix(vec3(1.0), clamp(by.rgb / max(dot(by.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.02), 0.5, 1.6), by.a * 0.4 * exp(-gHigh / 3.0));
    reflectedLight.directDiffuse *= tint;
    reflectedLight.indirectDiffuse *= tint;
  }`;
function massingMaterial(m: MeshStandardMaterial, k: Kit) {
  const walls = WALLS.map((c) => new k.Color(c));
  m.flatShading = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWalls = { value: walls };
    withImageryUniforms(sh);
    withNoise(k, sh);
    withNight(sh);
    withWallLight(k, sh, BOUNCED);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uWalls[4];\n${IMAGERY_PARS}${NOISE_PARS}${NIGHT_PARS}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
#ifdef USE_COLOR_ALPHA
        {
          vec3 nM = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); // from the camera: small, exact numbers up close
          // the tile's own height above the sea: the scene's grows north by the metre's own change, 0.4 m at 6 km
          float up = vPosM.y * (1.0 + vPosM.z * ${UP_PER_SOUTH_M.toExponential(4)});
          float a = floor(vColor.a * 255.0 + 0.5);
          float floorOff = mod(a, 64.0) / 64.0 * 3.2;
          int wi = int(a / 64.0);
          vec3 wall = wi == 0 ? uWalls[0] : wi == 1 ? uWalls[1] : wi == 2 ? uWalls[2] : uWalls[3];
          // Baguio's houses come in every pastel: a per-building tint, hashed from its roof colour and floor offset
          vec3 hv = fract(sin(vec3(dot(vColor.rgb, vec3(12.99, 78.23, 45.16)), dot(vColor.rgb, vec3(93.99, 67.35, 12.12)),
                                   dot(vColor.rgb, vec3(43.33, 93.53, 43.10))) + floorOff * 7.13) * 43758.5453);
          wall = mix(wall, wall * (0.8 + 0.4 * hv), 0.75);
          vec2 t = normalize(vec2(-nM.z, nM.x) + 1e-6);
          float u = dot(vPosL.xz, t);
          if (abs(nM.y) < 0.5) {
            vec2 c = vec2(u / 3.4, (up - floorOff) / 3.2); // the districts' bay (model/blender/landmarks/district.py)
            vec2 f = fract(c);
            // rain's streaks, strongest under the sills
            wall *= 1.0 - 0.4 * noiseAt(vec2(u, up / 6.0), 2.0).r * mix(1.0, 0.5, step(0.297, f.y));
            float win = step(abs(f.x - 0.5), 0.217) * step(0.297, f.y) * step(f.y, 0.734);
            float frame = win * (1.0 - step(abs(f.x - 0.5), 0.19) * step(0.33, f.y) * step(f.y, 0.70));
            // each window its own: glass tone, and some with drawn curtains
            float hw = fract(sin(dot(floor(c), vec2(127.1, 311.7)) + dot(vColor.rgb, vec3(17.0, 31.0, 7.0))) * 43758.5453);
            vec3 glass = vec3(0.30, 0.34, 0.40) * wall * (0.7 + 0.6 * hw);
            glass = mix(glass, vec3(0.78, 0.72, 0.62) * wall, step(0.82, hw) * 0.55);
            vec3 detail = mix(mix(wall, glass, win), wall * 1.06, frame);
            float fade = clamp(2.0 - 4.0 * max(fwidth(c.x), fwidth(c.y)), 0.0, 1.0);
            diffuseColor.rgb = mix(mix(wall, vec3(0.30, 0.34, 0.40) * wall, 0.18), detail, fade); // far: the average, steady
            // a third of the rooms are lit, brighter towards the ceiling; far off the wall takes their mean (a pane is 0.14 of its bay),
            // some houses more and some less
            gGlass = mix(0.14, (win - frame) * step(hw, 0.82), fade);
            totalEmissiveRadiance += uNight * mix(0.35 * 0.14 * (0.4 + 2.2 * hv.x * hv.x) * WINDOWS, (win - frame) * windowLight(fract(hw * 13.7), 0.35) * (0.6 + 0.8 * f.y), fade);
          } else if (abs(nM.y) < 0.99) {
            float r = u / 0.25;
            float fade = clamp(2.0 - 4.0 * fwidth(r), 0.0, 1.0);
            diffuseColor.rgb = vColor.rgb * mix(0.95, 0.9 + 0.1 * step(0.5, fract(r)), fade);
          } else {
            diffuseColor.rgb = vColor.rgb;
          }
          diffuseColor.a = 1.0;
          // roofs show the satellite photograph (imageryAtlas.ts), as in Google Earth
          ${IMAGERY_APPLY("step(0.5, abs(nM.y))")}
        }
#endif`,
      );
  };
  m.customProgramCacheKey = () => "massing";
  m.needsUpdate = true;
}

const farUrl = (t: TileEntry) => `/models/roads/far-${t.far}`;

/** Where the camera stands from the point the map looks at: metres up, and metres east and north from it to that point. */
function lensOf(map: MapLibreMap) {
  const reach = cameraReach({ height: map.getCanvas().clientHeight, fov: (map.getVerticalFieldOfView() * Math.PI) / 180, pitch: map.getPitch(),
    metresPerPixel: (EARTH_M * Math.cos((map.getCenter().lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom()) });
  const br = (map.getBearing() * Math.PI) / 180;
  return { ...reach, east: reach.backM * Math.sin(br), north: reach.backM * Math.cos(br) };
}

// The first idle, or IDLE_FALLBACK_MS after the layer first mounts, whichever comes first. On a slow
// link idle can keep slipping while tiles stream in (55 s measured at 6 KB/s, 2026-10-02), and a
// visitor who keeps panning might otherwise never see a model; 10 s keeps the first render clear.
const IDLE_FALLBACK_MS = 10_000;
const firstIdle = new WeakMap<MapLibreMap, Promise<void>>();
function whenFirstIdle(map: MapLibreMap) {
  let p = firstIdle.get(map);
  if (!p) {
    // MapView marks the container on the map's first idle; a layer remounted after a style swap finds it set.
    p = map.getContainer().getAttribute("data-map-idle") === "true"
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          map.once("idle", () => resolve());
          setTimeout(resolve, IDLE_FALLBACK_MS);
        });
    firstIdle.set(map, p);
  }
  return p;
}

// Everything 3D, kept for the visit: it outlives a style swap and a lost WebGL context, and the next map picks it up.
interface Landmark { entry: LandmarkEntry; batches: Batch[]; pictures: string[]; meshes: { mesh: Mesh; local: Matrix4 }[]; ground: number | null; up: number; box: Box; on: boolean }
interface World {
  scene: Scene;
  sky: HemisphereLight;
  key: DirectionalLight;
  rim: DirectionalLight;
  batches: Map<string, Batch>;
  landmarks: Map<string, Landmark>; // in the order they were last hidden or added
  tiles: Set<string>; // the tiles the view wants now, by batch and address
  lamps: Map<string, number[]>; // the street lamps of each road tile read so far
  lampLight: Lamps;
  flora: Group | null;
  kit: Group | null; // the small parts on houses
  version: number; // changes with what stands in the scene, for the shadows
  open: { slug: string | null; rising: number; at: number }; // the landmark whose sheet is open, how long it has been rising, and the last frame of that
}
let world: World | null = null;
function getWorld(k: Kit): World {
  if (world) return world;
  const scene = new k.Scene();
  const w: World = { scene, lamps: new Map(), lampLight: new Lamps(k, scene), sky: new k.HemisphereLight(), key: new k.DirectionalLight(), rim: new k.DirectionalLight(),
    batches: new Map(), landmarks: new Map(), tiles: new Set(), flora: null, kit: null, version: 0, open: { slug: null, rising: 0, at: 0 } };
  w.key.position.set(...toModel(SUN.azimuthDeg, SUN.altitudeDeg));
  w.scene.add(w.sky, w.key, w.rim); // render() sets their light by theme
  return (world = w);
}

function material(k: Kit, m: PartMaterial, painted: boolean, rounded: boolean, patch?: (m: MeshStandardMaterial, k: Kit) => void, roughness = m.roughness) {
  const mat = new k.MeshStandardMaterial({ color: new k.Color().fromArray(m.color), roughness, metalness: m.metalness, map: m.map,
    vertexColors: painted, flatShading: !rounded, side: m.doubleSided ? k.DoubleSide : k.FrontSide });
  mat.name = m.name;
  patch?.(mat, k);
  finishMaterial(mat);
  return mat;
}
const painted = (p: Part) => !!p.geometry.getAttribute("color");
const rounded = (p: Part) => !!p.geometry.getAttribute("normal"); // a hero, whose edges catch the light

// Room for about two street views each, so walking back and forth loads nothing again (lib/map/batch.ts grows on demand).
const ROOM = {
  massing: { vertices: 1 << 18, indices: 1 << 19, copies: 256 },
  road: { vertices: 1 << 19, indices: 1 << 20, copies: 256 },
  landmark: { vertices: 1 << 15, indices: 1 << 16, copies: 256 },
  pictured: { vertices: 1 << 12, indices: 1 << 13, copies: 32 }, // one for every large picture
};
function batchOf(k: Kit, w: World, key: string, room: keyof typeof ROOM, casts: boolean, make: () => MeshStandardMaterial) {
  let b = w.batches.get(key);
  if (!b) {
    b = new Batch(k, make(), ROOM[room], room === "landmark" || room === "pictured" ? (slug) => forget(w, slug) : undefined);
    if (casts) b.mesh.layers.enable(CASTS);
    w.batches.set(key, b);
    w.scene.add(b.mesh);
  }
  return b;
}

const HIDDEN_LANDMARKS = 24; // kept ready behind the view, with their pictures
function forget(w: World, slug: string) {
  const l = w.landmarks.get(slug);
  if (!l) return;
  w.landmarks.delete(slug);
  for (const b of l.batches) b.drop(slug);
  l.pictures.forEach(letGo);
  for (const { mesh } of l.meshes) {
    w.scene.remove(mesh);
    mesh.geometry.dispose();
    const m = mesh.material as MeshStandardMaterial;
    m.map?.dispose();
    m.dispose();
    if ((mesh as InstancedMesh).isInstancedMesh) (mesh as InstancedMesh).dispose();
  }
}

function addLandmark(k: Kit, w: World, entry: LandmarkEntry, parts: Part[]) {
  const walls = new k.Box3(), one = new k.Box3();
  for (const p of parts) {
    if (isGroundMaterial(p.material.name)) continue;
    p.geometry.computeBoundingBox();
    for (const at of p.matrices) walls.union(one.copy(p.geometry.boundingBox!).applyMatrix4(at));
  }
  const { min, max } = walls;
  const l: Landmark = { entry, batches: [], pictures: [], meshes: [], ground: null, up: 0, on: true, box: { x: (min.x + max.x) / 2, z: (min.z + max.z) / 2, w: (max.x - min.x) / 2 + 0.1, d: (max.z - min.z) / 2 + 0.1 } };
  w.landmarks.set(entry.slug, l);
  const plain = new Map<Batch, Part[]>();
  const nowhere = new k.Matrix4().makeScale(0, 0, 0); // until stand() knows the ground under it
  const pictures = new Map<Texture, ReturnType<typeof hold>>();
  for (const p of parts) {
    const m = p.material, photo = isGroundMaterial(m.name), casts = !photo || isRoof(m.name);
    const wet = m.name.endsWith("_water"), flies = m.name.endsWith("_flag"); // a flag has a picture: lm_common.py cloths
    const patch = photo ? imageryGround : wet ? water : (mat: MeshStandardMaterial, k: Kit) => {
      if (flies) flag(mat, p.geometry, k);
      else (m.map ? litPicture : weathered)(mat, k);
      opened(mat);
    };
    if (m.map && flies) { // it waves over its own length (wind.ts), so it can't share
      const mat = material(k, m, painted(p), rounded(p), patch), many = p.matrices.length > 1;
      const mesh = many ? new k.InstancedMesh(p.geometry, mat, p.matrices.length) : new k.Mesh(p.geometry, mat);
      if (many) p.matrices.forEach((x, i) => (mesh as InstancedMesh).setMatrixAt(i, x));
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      if (casts) mesh.layers.enable(CASTS);
      l.meshes.push({ mesh, local: many ? new k.Matrix4() : p.matrices[0] });
      w.scene.add(mesh);
      continue;
    }
    let own: ReturnType<typeof hold> | undefined;
    if (m.map) {
      own = pictures.get(m.map);
      if (!own) {
        pictures.set(m.map, (own = hold(k, m.map)));
        l.pictures.push(m.map.name);
      }
      placed(k, p.geometry, m.map, own.page);
    }
    // a tenth of roughness either way can't be seen, and lets the landmarks share their draw calls
    const roughness = Math.round(m.roughness * 10) / 10, paged = own?.page != null;
    const key = ["landmark", roughness, m.metalness, m.doubleSided, photo, wet, casts, painted(p), rounded(p), m.color, own && litKind(m.name), own && (paged ? "page" : m.map!.name)].join();
    const b = batchOf(k, w, key, own ? "pictured" : "landmark", casts, () => material(k, { ...m, map: own?.map ?? null }, painted(p), rounded(p), (mat, k) => {
      patch(mat, k);
      if (paged) stacked(mat);
    }, roughness));
    plain.set(b, [...(plain.get(b) ?? []), p]);
  }
  for (const [b, ps] of plain) {
    b.add(entry.slug, ps, nowhere);
    l.batches.push(b);
  }
}

function showLandmark(w: World, l: Landmark, on: boolean) {
  l.on = on;
  w.version++;
  for (const b of l.batches) b.show(l.entry.slug, on);
  for (const { mesh } of l.meshes) mesh.visible = on && l.ground != null;
  if (on) return;
  w.landmarks.delete(l.entry.slug);
  w.landmarks.set(l.entry.slug, l);
}

/** Set the landmarks on the terrain as it is drawn now; its height under them changes with the zoom's detail. */
function stand(k: Kit, w: World, map: MapLibreMap) {
  const { activeSheet, selectedSlug } = useMapStore.getState().ui, slug = activeSheet === "destination" ? selectedSlug : null;
  if (w.open.slug !== slug) w.open = { slug, rising: 0, at: 0 };
  const o = slug ? w.landmarks.get(slug) : undefined;
  // it rises once it is there and the camera has arrived, for those who like things to move
  if (o?.on && o.ground != null && w.open.rising < LIFT_MS && !map.isMoving() && mapQuality() === "full" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const now = performance.now();
    if (w.open.at) w.open.rising += Math.min(now - w.open.at, 50); // tiles arrive with the camera, and may hold a frame up
    w.open.at = now;
    map.triggerRepaint();
  }
  placeOpened();
  for (const l of w.landmarks.values()) {
    if (!l.on) continue;
    const { lng, lat, altitudeM, rotationDeg } = l.entry;
    const seen = map.queryTerrainElevation([lng, lat]), ground = seen != null && l.ground != null && Math.abs(seen - l.ground) < 0.01 ? l.ground : seen;
    if (ground == null) continue; // no terrain yet: try again next frame
    const open = slug === l.entry.slug, up = open ? lift(w.open.rising) : 0, still = ground === l.ground && up === l.up;
    if (still && !open) continue;
    const place = new k.Matrix4().fromArray(sceneMatrix({ lng, lat, rotationDeg }, ground + altitudeM + up));
    if (open) placeOpened(place, l.box);
    if (still) continue;
    if (ground !== l.ground) w.version++; // its shadow stays where it was while it rises
    l.ground = ground;
    l.up = up;
    for (const b of l.batches) b.place(l.entry.slug, place);
    for (const { mesh, local } of l.meshes) {
      mesh.matrix.multiplyMatrices(place, local);
      mesh.matrixWorldNeedsUpdate = true;
      mesh.visible = true;
    }
  }
}

/** A model file, read once however many ask for it while it is on its way; null when it can't be had. */
const loading = new Map<string, Promise<Part[] | null>>();
function load(k: Kit, url: string) {
  let p = loading.get(url);
  if (!p) {
    const [file, place] = url.split("#"); // a place: one of a pack's
    p = (place ? loadRecords(file).then((b) => glbIn(b!, +place)) : fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))))
      .then((b) => readGlb(k, b))
      .catch(() => null)
      .finally(() => loading.delete(url));
    loading.set(url, p);
  }
  return p;
}

// This frame's load (C6), for development, the reference views and the budget tests (?quality= in the address).
const reportsLoad = () => process.env.NODE_ENV !== "production" || new URLSearchParams(window.location.search).has("quality");

// The shadows repaint every ground tile in view, so they wait for the models to stop arriving, though not for ever. ESTIMATES
const SHADOWS_QUIET_MS = 350, SHADOWS_LATEST_MS = 2_500;

type ModelsLayer = CustomLayerInterface & { glow: ReturnType<typeof createGlow> | null };

function createLayer(map: MapLibreMap, k: Kit, w: World, shadow: CustomLayerInterface): ModelsLayer {
  let renderer: WebGLRenderer | null = null;
  let picture: ShadowPicture | null = null;
  let drawn = ""; // what the shadow picture shows
  let asked = "", askedAt = 0, since = 0, waiting: ReturnType<typeof setTimeout> | undefined;
  const camera: Camera = new k.Camera();
  const origin = new k.Matrix4().fromArray(originMatrix());
  const back = new k.Matrix4();
  const report = reportsLoad();
  // A new kind of surface is compiled beside the drawing and shown once it is ready, not waited for: on Windows each can take
  // the better part of a second. So is the ground of a park, until the photograph on it has arrived.
  const met = new WeakSet<Material>(), compiling = new Set<Material>();
  const ready = (r: WebGLRenderer, m: Material) => (r.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram?.isReady() ?? true;
  function warm(r: WebGLRenderer) {
    for (const m of compiling) if (ready(r, m)) compiling.delete(m);
    w.scene.traverse((o) => {
      const mesh = o as Mesh, m = mesh.material as Material | undefined;
      if (!m) return;
      if (!met.has(m)) {
        met.add(m);
        r.compile(mesh, camera, w.scene);
        if (!ready(r, m)) compiling.add(m);
      }
      if (compiling.has(m) || (!photographed() && isGroundMaterial(m.name) && !isRoof(m.name))) mesh.layers.disable(0);
      else mesh.layers.enable(0);
    });
    if (compiling.size) map.triggerRepaint();
  }
  return {
    id: LAYER_ID,
    type: "custom",
    renderingMode: "3d",
    glow: null, // full quality only
    onAdd(_map, gl) {
      renderer = new k.WebGLRenderer({ canvas: map.getCanvas(), context: gl });
      renderer.toneMapping = k.ACESFilmicToneMapping;
      renderer.autoClear = false;
      renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production"; // asking waits for the compiler
      setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());
      picture = new ShadowPicture(k, renderer, mapQuality() === "full");
      if (mapQuality() === "full") this.glow = createGlow(gl as WebGL2RenderingContext);
    },
    onRemove() {
      clearTimeout(waiting);
      picture?.dispose();
      picture = null;
      this.glow?.dispose();
      this.glow = null;
      renderer?.dispose();
      renderer = null;
    },
    // The shadows on the ground, drawn again once the view rests on something else (shadowPicture.ts).
    prerender(_gl, { renderTerrainHeightMap }) {
      const on = map.getZoom() >= NEAR_ZOOM;
      if (darken(on, document.documentElement.dataset.theme === "dark")) repaint();
      if (!on || !picture || !renderTerrainHeightMap || map.isMoving()) return;
      const lens = lensOf(map), c = map.getCenter(), [x, , z] = scenePoint(c.lng, c.lat, 0);
      // the camera stands behind the centre, and sees further past it than before it
      const area = pictureArea({ x: x + lens.east * 0.6, z: z - lens.north * 0.6 }, 1.15 * Math.hypot(lens.upM, lens.backM));
      const want = [w.version, area.x, area.z, area.r].join();
      if (want === drawn) return;
      const now = performance.now();
      if (want !== asked) [asked, askedAt] = [want, now];
      since ||= now;
      const wait = Math.min(askedAt + SHADOWS_QUIET_MS, since + SHADOWS_LATEST_MS) - now;
      if (wait > 0) {
        waiting ??= setTimeout(() => { waiting = undefined; map.triggerRepaint(); }, wait);
        return;
      }
      picture.draw(w.scene, area, map.getCenterElevation(), renderTerrainHeightMap);
      drawn = want;
      since = 0;
      repaint();
      function repaint() {
        shadow.terrainTileRevision!++;
        map.triggerRepaint();
      }
    },
    render(gl, options) {
      if (!renderer) return;
      // Mercator [0..1] -> clip, float64, times the scene's place in it, also float64: a float32 GPU matrix can't hold a
      // Mercator offset to the metre. Not options.modelViewProjectionMatrix: in MapLibre 5 that one works in world
      // pixels (maplibre-gl-dev.js getProjectionDataForCustomLayer, 5.24).
      camera.projectionMatrix.fromArray(options.defaultProjectionData.mainMatrix as unknown as number[]).multiply(origin);
      const e = back.copy(camera.projectionMatrix).invert().elements; // the camera is where clip x, y and w are all 0
      placeEye(e[8] / e[11], e[9] / e[11], e[10] / e[11]);
      placeLeaves(map.getBearing(), map.getPitch());
      stand(k, w, map);
      const night = document.documentElement.dataset.theme === "dark";
      const light = night ? NIGHT : DAY; // the photograph on the models is toned in its own shader
      placeImagery(night);
      placeNight(night);
      w.lampLight.place(night, w.lamps, w.tiles, map.getCanvas().height);
      placeHaze({ fov: options.fov, height: map.getCanvas().clientHeight, pitch: map.getPitch(), elevationM: map.getCenterElevation(),
        pixelsPerMetre: (512 * 2 ** map.getZoom()) / (EARTH_M * Math.cos((map.getCenter().lat * Math.PI) / 180)), farZ: options.farZ }, night);
      w.sky.color.set(light.sky.color);
      w.sky.groundColor.set(light.sky.ground);
      w.sky.intensity = light.sky.intensity;
      w.key.color.set(light.key.color);
      w.key.intensity = light.key.intensity;
      w.rim.color.set(light.rim.color);
      w.rim.intensity = light.rim.intensity;
      w.rim.position.set(...rimDirection(map.getBearing()));
      renderer.toneMappingExposure = light.exposure;
      if (this.glow && mapQuality() !== "full") { // it stepped down
        this.glow.dispose();
        this.glow = null;
      }
      const glow = night && map.getZoom() >= NEAR_ZOOM ? this.glow : null;
      glow?.clear();
      placeMarks(!!glow);
      renderer.resetState();
      warm(renderer);
      renderer.render(w.scene, camera);
      glow?.run(gl.drawingBufferWidth, gl.drawingBufferHeight);
      renderer.resetState(); // hand the shared context back clean, as MapLibre's three.js-on-terrain example does
      if (report) {
        const { render: { calls, triangles }, memory: { geometries, textures } } = renderer.info;
        (window as unknown as { __renderInfo?: unknown }).__renderInfo = { calls, triangles, geometries, textures, lift: w.landmarks.get(w.open.slug ?? "")?.up ?? 0 };
      }
    },
  };
}

export function useModelLayer(map: MapLibreMap) {
  useEffect(() => {
    let cancelled = false;
    let layerAdded = false;
    let kitLoaded: Kit | null = null;

    function addLayers(k: Kit) {
      const shadow = createShadowLayer();
      // over all that MapLibre paints on the terrain, under its first name: between two names they would drape the terrain
      // twice, and over the names the buildings hid them
      const above = map.getStyle().layers.find((l) => l.type === "symbol" && l.layout?.visibility !== "none")?.id;
      map.addLayer(shadow, above);
      map.addLayer(createLayer(map, k, getWorld(k), shadow), above);
    }
    const removeLayers = () => {
      for (const id of [LAYER_ID, SHADOW_LAYER_ID]) if (map.getLayer(id)) map.removeLayer(id);
    };

    /** Put the layer on the map, once there is something to draw. */
    function present(k: Kit) {
      kitLoaded = k;
      if (!layerAdded) {
        try {
          addLayers(k);
          layerAdded = true;
        } catch {
          return; // style mid-swap; the remount on the next styleGeneration re-adds it
        }
      }
      map.triggerRepaint();
    }

    async function want(e: LandmarkEntry) {
      const k = await loadKit(), w = getWorld(k);
      if (!w.landmarks.has(e.slug)) {
        const parts = await load(k, e.url);
        if (parts && !w.landmarks.has(e.slug)) addLandmark(k, w, e, parts);
      }
      if (cancelled || isTornDown(map)) return;
      const l = w.landmarks.get(e.slug);
      if (!l) return;
      if (l.on !== inReach.has(e.slug)) showLandmark(w, l, !l.on);
      if (l.on) present(k);
    }

    // Massing tiles take the window shader; road tiles are plain vertex colours (flat shaded, no normals shipped).
    async function wantTile(t: TileEntry, kind: "massing" | "road", url = t.url) {
      const k = await loadKit(), w = getWorld(k), key = `${kind}:${url}`;
      if (!w.batches.get(kind)?.has(key)) {
        const parts = await load(k, url);
        if (!parts || cancelled || isTornDown(map)) return;
        const b = batchOf(k, w, kind, kind, kind === "massing", () => material(k, parts[0].material, true, false, kind === "road" ? roadMaterial : massingMaterial));
        const place = new k.Matrix4().fromArray(sceneMatrix({ lng: t.anchor[0], lat: t.anchor[1], rotationDeg: 0 }, 0));
        if (!b.has(key)) b.add(key, parts, place);
        if (kind === "road" && !w.lamps.has(key)) w.lamps.set(key, lampsIn(k, parts, place));
      }
      if (cancelled || isTornDown(map)) return;
      const b = w.batches.get(kind)!, on = w.tiles.has(key);
      b.show(key, on);
      w.version++;
      if (on && t.far) b.show(`road:${url === t.url ? farUrl(t) : t.url}`, false); // the tile's other version, the moment this one can take over
      present(k);
      if (kind === "massing" && map.getLayer(BASEMAP_BUILDINGS)) map.setLayoutProperty(BASEMAP_BUILDINGS, "visibility", "none");
    }

    /** The tiles of small things (trees, kit) in view and within `reachM` of its centre: `d` metres from the camera, their
     * centres `ox` east and `oz` south of the view's, and their own metre in its (Web Mercator's scale grows northward). */
    function recordTiles(idx: { z: number; tiles: RecordTile[] }, reachM: number) {
      const c = map.getCenter(), b = map.getBounds(), n = 2 ** idx.z, kA = EARTH_M * Math.cos((c.lat * Math.PI) / 180);
      const lat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
      const ax = mercX(c.lng), ay = mercY(c.lat), lens = lensOf(map);
      return idx.tiles.flatMap((t) => {
        const [x, y] = t, west = (x / n) * 360 - 180, east = ((x + 1) / n) * 360 - 180;
        if (east < b.getWest() || west > b.getEast() || lat(y) < b.getSouth() || lat(y + 1) > b.getNorth()) return [];
        const ox = ((x + 0.5) / n - ax) * kA, oz = ((y + 0.5) / n - ay) * kA;
        if (Math.hypot(ox, oz) > reachM) return [];
        return [{ t, d: Math.hypot(ox + lens.east, oz - lens.north), ox, oz, s: Math.cos((c.lat * Math.PI) / 180) / Math.cos((lat(y + 0.5) * Math.PI) / 180) }];
      });
    }
    /** A group of copies, placed in metres around `c`. */
    function stood(k: Kit, w: World, slot: "flora" | "kit", c: { lng: number; lat: number }, meshes: InstancedMesh[]) {
      const old = w[slot];
      if (old) {
        w.scene.remove(old);
        for (const o of old.children) (o as InstancedMesh).dispose();
        w[slot] = null;
      }
      if (old || meshes.length) w.version++;
      if (!meshes.length) return;
      const group = new k.Group();
      for (const m of meshes) {
        m.frustumCulled = false; // one mesh spans the whole reach; the tiles out of view are left out
        m.layers.enable(CASTS);
        group.add(m);
      }
      group.matrixAutoUpdate = false;
      group.matrix.fromArray(sceneMatrix({ lng: c.lng, lat: c.lat, rotationDeg: 0, webMercator: true }, 0));
      group.matrixWorldNeedsUpdate = true;
      w[slot] = group;
      w.scene.add(group);
      present(k);
    }

    // The flora within reach, merged into one InstancedMesh per archetype and detail level (about 24 draw calls in all),
    // in metres around the map centre at the time of the rebuild. A rebuild superseded by a newer one is dropped.
    let floraGen = 0;
    async function refreshFlora(k: Kit) {
      const gen = ++floraGen;
      const w = getWorld(k), c0 = map.getCenter();
      if (map.getZoom() < NEAR_ZOOM) return stood(k, w, "flora", c0, []);
      const idx = await loadFloraIndex();
      if (!idx || cancelled || isTornDown(map) || gen !== floraGen) return;
      floraKit ??= load(k, idx.archetypes).then((parts) => parts && { geo: new Map(parts.map((p) => [p.name, p.geometry])), mat: floraMaterial(k), leaves: leafMaterial(k) });
      const fk = await floraKit;
      if (!fk) return;
      const c = c0, want = recordTiles(idx, FLORA_REACH_M);
      const data = await Promise.all(want.map((w) => loadRecords(`/models/flora/${w.t[4]}`)));
      if (cancelled || isTornDown(map) || gen !== floraGen) return;
      const A = idx.ref.length;
      const lists: number[][] = Array.from({ length: 3 * A }, () => []); // [close|mid|far][archetype] -> record refs (tile, offset)
      const lens = lensOf(map), { closeM, midM } = FLORA_DETAIL[mapQuality()];
      want.forEach((w, i) => {
        const buf = data[i];
        if (!buf) return;
        const near = w.d < FLORA_NEAR_M;
        const count = buf.length / 8;
        const take = w.d >= FLORA_THIN_M ? count >> 1 : count;
        for (let r = 0; r < take; r++) {
          const a = idx.species[buf[r * 8 + 6]][0];
          if (!near && a >= idx.far) continue; // people, shrubs and rocks: near only
          let level = near ? 0 : 2;
          if (near && a < idx.far) {
            const at = r * 8, ex = (buf[at] + 256 * buf[at + 1]) / 80 - 400, ny = (buf[at + 2] + 256 * buf[at + 3]) / 80 - 400;
            const d = Math.hypot(w.ox + ex + lens.east, w.oz - ny - lens.north);
            level = d < closeM ? 0 : d < midM ? 1 : 2;
          }
          lists[level * A + a].push(i, r);
        }
      });
      const meshes: InstancedMesh[] = [];
      const tint = idx.species.map(([, r, g, bl]: FloraIndex["species"][number]) => [srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(bl / 255)]);
      lists.forEach((refs, li) => {
        const a = li % A;
        const geo = fk.geo.get(idx.meshes[a] + ["", "_mid", "_lod"][Math.floor(li / A)]);
        if (!refs.length || !geo) return;
        const m = new k.InstancedMesh(geo, geo.getAttribute("leaf") ? fk.leaves : fk.mat, refs.length / 2);
        const mat = m.instanceMatrix.array as Float32Array;
        const col = new Float32Array((refs.length / 2) * 3);
        for (let q = 0; q < refs.length; q += 2) {
          const w = want[refs[q]], buf = data[refs[q]]!, o = refs[q + 1] * 8;
          const dv = new DataView(buf.buffer, buf.byteOffset + o, 8);
          const ex = dv.getUint16(0, true) / 80 - 400, ny = dv.getUint16(2, true) / 80 - 400;
          const up = w.t[3] + dv.getUint16(4, true) / 20;
          const sp = buf[o + 6], h = buf[o + 7] / 8;
          const sc = h / idx.ref[a];
          const hash = (dv.getUint16(0, true) * 73_856_093) ^ (dv.getUint16(2, true) * 19_349_663);
          const yaw = ((hash >>> 0) % 628) / 100, cs = Math.cos(yaw) * sc, sn = Math.sin(yaw) * sc;
          const j = (q / 2) * 16;
          mat.set([cs, 0, -sn, 0, 0, sc, 0, 0, sn, 0, cs, 0, w.ox + ex * w.s, up, w.oz - ny * w.s, 1], j);
          const v = 0.9 + (((hash >>> 8) % 21) / 100);
          col.set([tint[sp][0] * v, tint[sp][1] * v, tint[sp][2] * v], (q / 2) * 3);
        }
        m.instanceColor = new k.InstancedBufferAttribute(col, 3);
        meshes.push(m);
      });
      if (process.env.NODE_ENV !== "production") {
        (window as unknown as { __floraInfo?: unknown }).__floraInfo = {
          tiles: want.length,
          meshes: meshes.length,
          instances: lists.reduce((s2, l) => s2 + l.length / 2, 0),
          triangles: lists.reduce((s2, l, li) => s2 + (l.length / 2) * ((fk.geo.get(idx.meshes[li % A] + ["", "_mid", "_lod"][Math.floor(li / A)])?.index?.count ?? 0) / 3), 0),
        };
      }
      stood(k, w, "flora", c, meshes);
    }

    // The small parts on ordinary houses (kit.ts), close up only.
    let kitGen = 0;
    async function refreshParts(k: Kit) {
      const gen = ++kitGen, w = getWorld(k), c = map.getCenter(), { fromPxPerM, reachM } = KIT_REACH[mapQuality()];
      const stale = () => cancelled || isTornDown(map) || gen !== kitGen;
      const lens = lensOf(map);
      if (lens.focalPx / Math.hypot(lens.upM, lens.backM) < fromPxPerM) return stood(k, w, "kit", c, []);
      const idx = await loadPartsIndex();
      if (!idx || stale()) return;
      partsKit ??= load(k, idx.parts).then((parts) => parts && { geo: new Map(parts.map((p) => [p.name, p.geometry])), mat: floraMaterial(k) });
      const tiles = recordTiles(idx, reachM + 450); // a tile's corner is 415 m from its centre
      const [made, ...data] = await Promise.all([partsKit, ...tiles.map(({ t }) => loadRecords(`/models/kit/${t[4]}`))]);
      if (!made || stale()) return;
      stood(k, w, "kit", c, partCopies(k, made, idx, tiles.flatMap((t, i) => (data[i] ? [{ ...t, low: t.t[3], records: data[i] }] : [])), reachM));
    }

    let updates = 0;
    let inReach = new Set<string>();
    async function update() {
      const gen = ++updates;
      const entries = await loadIndex();
      if (cancelled || isTornDown(map) || gen !== updates) return;
      const selected = useMapStore.getState().ui.selectedSlug;
      const near = map.getZoom() >= NEAR_ZOOM ? map.getBounds() : null;
      // a landmark spans up to a few hundred metres from its anchor (Session Road: 440 m of street), so it loads when the
      // anchor is within LANDMARK_PAD_DEG of the view, not only on screen (its far end vanished at close zoom)
      inReach = landmarksInReach(entries, near && { west: near.getWest(), south: near.getSouth(), east: near.getEast(),
        north: near.getNorth() }, selected, LANDMARK_PAD_DEG);
      // landmarks out of reach are hidden, and past HIDDEN_LANDMARKS let go, the longest hidden first
      if (world) {
        for (const l of [...world.landmarks.values()]) if (l.on && !inReach.has(l.entry.slug)) showLandmark(world, l, false);
        const hidden = [...world.landmarks.values()].filter((l) => !l.on);
        for (const l of hidden.slice(0, Math.max(0, hidden.length - HIDDEN_LANDMARKS))) forget(world, l.entry.slug);
      }
      for (const e of entries) if (inReach.has(e.slug)) void want(e);
      const [tiles, roads] = await Promise.all([loadTileIndex(), near ? loadRoadIndex() : ([] as TileEntry[])]);
      if (cancelled || isTornDown(map) || gen !== updates) return;
      const b = map.getBounds();
      // Far tiles stop at a radius that halves per zoom level (2.4 km at the default 13.5): toward a pitched view's
      // horizon a pixel spans tens of metres, and the tiles there would only cost bytes (contract C6, 1 MiB).
      const c = map.getCenter();
      const kx = 111_320 * Math.cos((c.lat * Math.PI) / 180);
      const away = ({ bbox: [w, s, e, n] }: TileEntry, p: { lng: number; lat: number }) =>
        Math.hypot((Math.max(w, Math.min(p.lng, e)) - p.lng) * kx, (Math.max(s, Math.min(p.lat, n)) - p.lat) * 110_574);
      const inView = (reach: number) => (t: TileEntry) => {
        const [w, s, e, n] = t.bbox;
        return !(e < b.getWest() || w > b.getEast() || n < b.getSouth() || s > b.getNorth()) && away(t, c) <= reach;
      };
      const lens = lensOf(map), foot = { lng: c.lng - lens.east / kx, lat: c.lat - lens.north / 110_574 };
      const pxPerM = (t: TileEntry) => lens.focalPx / Math.hypot(away(t, foot), lens.upM);
      const massing = near ? tiles.near.filter(inView(Infinity)).filter((t) => seesBuildings(pxPerM(t), mapQuality()))
        : tiles.far.filter(inView(FAR_REACH_M * 2 ** (14 - map.getZoom())));
      // each stretch of road in the detail its size on screen can show
      const streets = roads.filter(inView(ROAD_REACH_M)).map((t) => {
        return { t, url: t.far && !seesDetail(pxPerM(t), !!world?.tiles.has(`road:${t.url}`), mapQuality()) ? farUrl(t) : t.url };
      });
      void loadKit().then((k) => {
        if (cancelled) return;
        updateAtlas(k, c.lng, c.lat, map.getZoom(), near !== null, () => map.triggerRepaint());
        if (near) void loadSurfaces(k, () => map.triggerRepaint());
        void refreshFlora(k);
        void refreshParts(k);
      });
      const w = getWorld(await loadKit());
      if (cancelled || isTornDown(map) || gen !== updates) return;
      w.tiles = new Set([...massing.map((t) => `massing:${t.url}`), ...streets.map((s) => `road:${s.url}`)]);
      await Promise.all([...massing.map((t) => wantTile(t, "massing")), ...streets.map((s) => wantTile(s.t, "road", s.url))]);
      if (cancelled || isTornDown(map) || gen !== updates) return;
      // only now: the old detail level stays up until the new one is in, so zooming past 15 never empties the streets
      w.batches.get("massing")?.only(w.tiles);
      w.batches.get("road")?.only(w.tiles);
      w.version++;
      map.triggerRepaint();
    }

    // MapLibre rebuilds its own GL state on restore; ours belongs to a dead context. Re-adding the
    // layer runs onAdd again with the new context, and three re-uploads the cached geometry.
    // Deferred a frame: inside the restore event MapLibre hasn't rebuilt its painter yet (re-adding there threw
    // "reading 'shaderPreludeCode'", e2e model-context-loss).
    const onRestored = () =>
      requestAnimationFrame(() => {
        if (!kitLoaded || cancelled || isTornDown(map)) return;
        removeLayers();
        try {
          addLayers(kitLoaded);
        } catch {
          layerAdded = false; // style mid-swap; the next show() re-adds it
        }
        map.triggerRepaint();
      });
    map.on("webglcontextrestored", onRestored);

    let stopMotion = () => {}, stopWatch = () => {};
    whenFirstIdle(map).then(() => {
      if (cancelled) return;
      stopMotion = startMotion(map, mapQuality(), wind.uTime, wind.uSway);
      stopWatch = watchPace(map, () => {
        if (!stepDown()) return stopWatch();
        if (mapQuality() !== "full") stopMotion();
        map.setPixelRatio(mapPixelRatio());
        choosePhoto(map);
        void update();
      });
      if (!map.isMoving()) void update(); // a direct link tilts in now: its end asks for the models of the view it stops at
      map.on("moveend", update);
    });
    const unsubscribe = useMapStore.subscribe((s, prev) => {
      if (s.ui.selectedSlug !== prev.ui.selectedSlug) void whenFirstIdle(map).then(update);
      if (s.ui.activeSheet !== prev.ui.activeSheet) map.triggerRepaint(); // an opened landmark catches the light, a closed one no more
    });

    return () => {
      cancelled = true;
      unsubscribe();
      stopMotion();
      stopWatch();
      if (isTornDown(map)) return;
      map.off("moveend", update);
      map.off("webglcontextrestored", onRestored);
      removeLayers();
    };
  }, [map]);
}
