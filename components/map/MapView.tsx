"use client";

// The MapLibre GL canvas. Initializes the map (3D terrain; flat on phones), wires camera state
// back into the store, and mounts the imperative layers once the style is ready.
// Uses OpenFreeMap tiles + AWS Terrarium terrain — no account, key, or token.
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { X } from "lucide-react";
import { Map as MapLibreMap, type MapMouseEvent } from "@/lib/map/maplibre";
import { mapQuality } from "@/lib/map/quality";
import { useMapStore } from "@/stores/useMapStore";
import { BAGUIO_BOUNDS, DEFAULT_CAMERA } from "@/lib/constants";
import type { TerrainConfig } from "@/types/api";
import { Text3D } from "@/components/site/Text3D";
import { MapLayers } from "./MapLayers";
import { applyEarthBasemap, blankMissingIcons } from "./basemapTheme";
import { BASEMAP_STYLE, TERRAIN_EXAGGERATION, applyTerrain, applySky } from "@/lib/map/sources";
import { flatMapOptions, useFlatMap } from "@/lib/map/flat";
import demoMap from "@/public/home/demo-map.jpg";

/** Expand [minLng,minLat,maxLng,maxLat] outward so panning has a little slack. */
function expandBounds(
  b: [number, number, number, number],
  pad = 0.03,
): [[number, number], [number, number]] {
  return [
    [b[0] - pad, b[1] - pad],
    [b[2] + pad, b[3] + pad],
  ];
}

/** Flat on phones, 3D elsewhere. A window resized across the line gets a fresh map of the other kind. */
export function MapView() {
  const flat = useFlatMap();
  return <MapCanvas key={String(flat)} flat={flat} />;
}

function MapCanvas({ flat }: { flat: boolean }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);
  // Basemap/DEM tile failures surface a single dismissible notice over the
  // canvas. Once the user dismisses it we stay quiet for the session.
  const [tileError, setTileError] = useState(false);
  const errorDismissed = useRef(false);
  const styleGeneration = useMapStore((s) => s.ui.styleGeneration);
  const storeMap = useMapStore((s) => s.map);
  const unavailable = useMapStore((s) => s.mapUnavailable);
  // True while the stylesheet is in flight, from map construction until style.load. In that window
  // MapLibre has torn down style.projection, and any frame rendered against it
  // throws (Painter.useProgram dereferences style.projection.shaderPreludeCode).
  // Starts true: the initial style is in flight the moment the map is created.
  const styleInFlightRef = useRef(true);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: BASEMAP_STYLE,
        center: DEFAULT_CAMERA.center as [number, number],
        zoom: DEFAULT_CAMERA.zoom,
        pitch: DEFAULT_CAMERA.pitch,
        bearing: DEFAULT_CAMERA.bearing,
        maxBounds: expandBounds(BAGUIO_BOUNDS),
        maxPitch: 80,
        cooperativeGestures: false,
        // At most 2 device pixels per CSS pixel: the map and its 3D layer share this one canvas.
        pixelRatio: Math.min(window.devicePixelRatio, 2),
        // Smoothed edges cost fill rate, so only a strong device gets them (MapLibre's default is none).
        canvasContextAttributes: { antialias: !flat && mapQuality() === "full" },
        ...(flat && flatMapOptions()),
      });
      if (flat) map.touchZoomRotate.disableRotation();
    } catch {
      // MapLibre throws here when no WebGL context can be created (disabled,
      // blocklisted GPU, headless). Show MapFallback instead of the route's
      // error page.
      useMapStore.getState().setMapUnavailable();
      return;
    }
    mapRef.current = map;
    useMapStore.getState().setMap(map);

    // applyTerrain (lib/map/sources) sets up the 3D relief on style.load and again after the /api/geo/terrain fetch.
    // addSource is guarded (idempotent); setTerrain/setSky are cheap.

    // Pull terrain config (works without a DB — pure constants), fall back safely.
    let exaggeration = TERRAIN_EXAGGERATION;
    if (!flat) fetch("/api/geo/terrain")
      .then((res) => (res.ok ? (res.json() as Promise<TerrainConfig>) : null))
      .then((cfg) => {
        if (cfg) exaggeration = cfg.exaggeration;
      })
      .catch(() => {})
      .finally(() => {
        if (!map.isStyleLoaded()) return;
        applyTerrain(map, exaggeration);
      });

    // The satellite imagery under the 3D city (owner 2026-10-07: "used the satellite view to combine with the
    // existing 3d model", Google Earth-like; the satellite toggle is gone). Then bump the generation: the resulting
    // commit is the ONLY place MapLayers mounts, and at that instant the style spec is guaranteed loaded, the exact
    // flag addSource's _checkLoaded asserts.
    const onStyleLoad = () => {
      styleInFlightRef.current = false;
      if (!flat) applyTerrain(map, exaggeration);
      applyEarthBasemap(map);
      useMapStore.getState().bumpStyleGeneration();
      setReady(true);
    };
    map.on("style.load", onStyleLoad);

    // The theme toggle flips data-theme on <html> without a reload. Re-dye the
    // imagery, labels and sky in place; paint writes need no style swap. Before
    // style.load, onStyleLoad applies the current theme itself.
    const themeObserver = new MutationObserver(() => {
      // Not isStyleLoaded(): that also waits on tiles, so a toggle during a
      // fly or a tile load was dropped and the map kept the old palette.
      if (styleInFlightRef.current) return;
      applySky(map);
      applyEarthBasemap(map);
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    // Debounced camera -> store sync.
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const onMoveEnd = () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => {
        const c = map.getCenter();
        const b = map.getBounds();
        useMapStore.getState().setCamera({
          center: [c.lng, c.lat],
          zoom: map.getZoom(),
          pitch: map.getPitch(),
          bearing: map.getBearing(),
        });
        if (b) {
          useMapStore.getState().setBounds([
            b.getWest(),
            b.getSouth(),
            b.getEast(),
            b.getNorth(),
          ]);
        }
      }, 300);
    };
    map.on("moveend", onMoveEnd);

    // Seed initial bounds so the first marker fetch fires.
    const onLoad = () => {
      const b = map.getBounds();
      if (b) {
        useMapStore.getState().setBounds([
          b.getWest(),
          b.getSouth(),
          b.getEast(),
          b.getNorth(),
        ]);
      }
    };
    map.on("load", onLoad);
    // data-map-idle: set on the map's first idle, synchronously, before any other idle listener runs. The 3D layer
    // waits for it (contract C5, ModelLayer whenFirstIdle) and the lazy-load e2e test reads it.
    map.once("idle", () => map.getContainer().setAttribute("data-map-idle", "true"));

    // Fare-picking: any click while picking places the origin/destination point.
    const onMapClick = (e: MapMouseEvent) => {
      const { fareQuery } = useMapStore.getState().transit;
      if (!fareQuery.picking) return;
      const coord: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      useMapStore.getState().setFareQuery({ [fareQuery.picking]: coord, picking: null });
    };
    map.on("click", onMapClick);
    blankMissingIcons(map);

    // Tile/network failures (basemap raster, vector tiles, or the Terrarium DEM)
    // fire `error` repeatedly — one per failed tile. Collapse them into a single
    // notice: React bails on setState(true) when already true, and once the user
    // dismisses it we suppress the rest for the session.
    const onError = () => {
      if (errorDismissed.current) return;
      setTileError(true);
    };
    map.on("error", onError);

    // MapLibre drives rendering purely via requestAnimationFrame, which the
    // browser pauses whenever the tab/window is hidden. Unlike resize or user
    // interaction, MapLibre 5.x has NO visibilitychange handler (verified: zero
    // such listeners in maplibre-gl 5.24), so a map that starts or finishes
    // loading while the page is backgrounded can be left showing only its blank
    // clear-color until the user happens to pan/zoom. Force a repaint (and a
    // resize, in case the container changed while hidden) when the page becomes
    // visible again so the current map state always paints.
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      map.resize();
      // Skip the nudge only while a stylesheet is in flight (see
      // styleInFlightRef) — forcing a frame then throws inside MapLibre. Note
      // this deliberately does NOT use map.isStyleLoaded(): that also waits on
      // every source, so it stays false long after rendering is safe, which
      // would suppress the repaint in the common "finished loading while
      // hidden" case this handler exists to fix. The pending style.load paints
      // on its own, so skipping during the swap loses nothing.
      if (!styleInFlightRef.current) map.triggerRepaint();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (debounce) clearTimeout(debounce);
      map.off("style.load", onStyleLoad);
      themeObserver.disconnect();
      map.off("moveend", onMoveEnd);
      map.off("load", onLoad);
      map.off("click", onMapClick);
      map.off("error", onError);
      document.removeEventListener("visibilitychange", onVisibility);
      useMapStore.getState().setMap(null);
      mapRef.current = null;
      map.remove();
    };
  }, [flat]);

  if (unavailable) return <MapFallback />;
  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="size-full" aria-label={flat ? "Baguio City map" : "Baguio City 3D map"} />
      {ready && storeMap && (
        <MapLayers key={styleGeneration} map={storeMap} flat={flat} />
      )}

      {tileError && (
        <div
          role="status"
          className="absolute left-1/2 top-28 z-hud flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-3 bg-card/95 px-4 py-2.5 shadow-lg ring-1 ring-foreground/10 backdrop-blur animate-in fade-in slide-in-from-top-2 duration-200 ease-out motion-reduce:animate-none xl:top-16"
        >
          <div className="flex min-w-0 flex-col">
            <span className="readout text-muted-foreground">Map tiles</span>
            <span className="mt-1 text-xs text-foreground">Some map tiles didn&apos;t load.</span>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="shrink-0 bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Reload
          </button>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => {
              errorDismissed.current = true;
              setTileError(false);
            }}
            className="flex size-7 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}

const FALLBACK_LINKS = [
  { href: "/destinations", label: "Destinations" },
  { href: "/transit", label: "Jeepney routes and fares" },
  { href: "/eat-stay", label: "Places to eat and stay" },
  { href: "/history", label: "History" },
];

/** No WebGL: a still of the map, and the pages that carry the same content. */
function MapFallback() {
  return (
    <div className="absolute inset-0">
      <Image
        src={demoMap}
        alt="Still of the map: Baguio on its hills, from the air"
        fill
        sizes="100vw"
        className="object-cover"
      />
      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div className="weave-edge max-w-md border-y border-r border-border bg-card p-6">
          <h1 className="font-display text-2xl text-foreground"><Text3D>Your browser can&apos;t show the 3D map</Text3D></h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            The map needs WebGL, which is off or unsupported here. Turning on hardware acceleration in your
            browser settings, or trying another browser, may bring it back. The same places, routes and history
            are on these pages:
          </p>
          <ul className="mt-4 space-y-2 text-sm font-medium">
            {FALLBACK_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-primary underline-offset-4 hover:underline">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">
            Imagery © Esri, Maxar, Earthstar Geographics. Map data © OpenStreetMap contributors, OpenFreeMap. Terrain: Mapzen / Tilezen, AWS Open Data
          </p>
        </div>
      </div>
    </div>
  );
}

export default MapView;
