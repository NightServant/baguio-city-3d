"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Map as MapLibreMap } from "maplibre-gl";
import { applyEarthBasemap, blankMissingIcons } from "@/components/map/basemapTheme";
import { DEFAULT_CAMERA } from "@/lib/constants";
import { flatMapOptions, useFlatMap } from "@/lib/map/flat";
import { BASEMAP_STYLE, applyTerrain, applySky } from "@/lib/map/sources";
import { Text3D } from "@/components/site/Text3D";
import { cn } from "@/lib/utils";
import demoMap from "@/public/home/demo-map.jpg";

export interface DemoTarget {
  slug: string;
  name: string;
  lng: number;
  lat: number;
}

type Stage = "poster" | "loading" | "live" | "static";

type CaptionKind = "static" | "target" | "loading" | "idle";

/** Which caption to show. Pulled out so the choice is testable without a DOM. */
export function captionKind(stage: Stage, target: DemoTarget | null): CaptionKind {
  if (stage === "static") return "static";
  if (target) return "target";
  if (stage === "loading") return "loading";
  return "idle";
}

/**
 * The real map, on the homepage. MapLibre loads only when this scrolls into
 * view (and not at all on Save-Data), so the page's first paint is an image.
 * It moves only when `target` changes, and `target` only changes when a
 * visitor picks a place in the carousel. If the live map can't come up at all
 * (Save-Data, a failed chunk load, no WebGL, or a style that errors before
 * going live) it falls back to the `"static"` stage: an honest still with a
 * link to the real map, never claiming to show anything live.
 */
export function MapDemo({ target }: { target: DemoTarget | null }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const themeObserverRef = useRef<MutationObserver | null>(null);
  const [stage, setStage] = useState<Stage>("poster");
  // Read Save-Data through useSyncExternalStore, not a useState initializer:
  // the server always renders "poster" (getServerSnapshot below), so reading
  // navigator.connection directly during the first client render would make
  // that render disagree with the server's and React 19 would throw a
  // hydration error. useSyncExternalStore's contract guarantees the first
  // client render also returns the server snapshot; the real value (if
  // different) lands in a later, post-hydration render.
  const saveData = useSyncExternalStore(
    () => () => {},
    () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
    () => false,
  );
  const flat = useFlatMap();
  // What to actually show: forced to "static" for Save-Data visitors
  // regardless of the (never-advancing) internal stage state.
  const shown: Stage = saveData ? "static" : stage;

  useEffect(() => {
    if (saveData) return; // Save-Data visitors stay on the static stage; nothing to load
    const frame = frameRef.current;
    if (!frame) return;
    let cancelled = false;

    async function loadMap() {
      try {
        const { Map } = await import("@/lib/map/maplibre");
        if (cancelled || !canvasRef.current) return;
        const map = new Map({
          container: canvasRef.current,
          style: BASEMAP_STYLE,
          center: DEFAULT_CAMERA.center as [number, number],
          zoom: DEFAULT_CAMERA.zoom,
          pitch: DEFAULT_CAMERA.pitch,
          bearing: DEFAULT_CAMERA.bearing,
          scrollZoom: false, // never hijack page scrolling
          cooperativeGestures: true,
          attributionControl: { compact: true },
          ...(flat && flatMapOptions()),
        });
        if (flat) map.touchZoomRotate.disableRotation();
        mapRef.current = map;
        blankMissingIcons(map);

        let becameLive = false;
        let styleReady = false;
        map.on("style.load", () => {
          styleReady = true;
          if (!flat) applyTerrain(map);
          applyEarthBasemap(map);
        });
        map.once("idle", () => {
          becameLive = true;
          if (!cancelled) setStage("live");
        });
        // A style-level error that fires before the map ever goes live means
        // it never will on its own; fall back honestly instead of leaving
        // "Loading the terrain…" up forever. A single dropped tile is not a
        // style failure — MapLibre fires "error" with a `tile` property for
        // every non-404 tile failure, and one flaky tile on a phone
        // connection shouldn't tear down a map that would otherwise have
        // come up fine. Errors after going live (e.g. a dropped tile once
        // live) are left alone too, same as the full map page.
        map.on("error", (e) => {
          if (becameLive || cancelled || "tile" in e) return;
          setStage("static");
          map.remove();
          if (mapRef.current === map) mapRef.current = null;
          themeObserverRef.current?.disconnect();
          themeObserverRef.current = null;
        });

        // Mirrors MapView's themeObserver: the header's theme toggle flips
        // data-theme on <html> without a reload, so re-dye in place.
        // Gate on the style itself, not isStyleLoaded(): that also waits on
        // tiles, so a toggle mid-fly was dropped and the map kept the old
        // palette. A toggle before style.load is picked up by that handler.
        const themeObserver = new MutationObserver(() => {
          if (!styleReady) return;
          applySky(map);
          applyEarthBasemap(map);
        });
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
        themeObserverRef.current = themeObserver;
      } catch {
        if (!cancelled) setStage("static");
      }
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        setStage("loading");
        void loadMap();
      },
      { rootMargin: "200px" },
    );
    io.observe(frame);

    return () => {
      cancelled = true;
      io.disconnect();
      themeObserverRef.current?.disconnect();
      themeObserverRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [saveData, flat]);

  // Fly to the picked place. Keyed on the slug (not target's object identity)
  // so an inline object literal from the parent doesn't re-fly the map on
  // every render.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || shown !== "live" || !target) return;
    const to = { center: [target.lng, target.lat] as [number, number], zoom: 15.2, pitch: 62, bearing: -20 };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) map.jumpTo(to);
    else map.flyTo({ ...to, duration: 2400 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.slug, shown]);

  const kind = captionKind(shown, target);

  return (
    <figure className="weave-edge border-y border-r border-border bg-card">
      <div ref={frameRef} className="relative aspect-[4/3] w-full overflow-hidden sm:aspect-[16/10]">
        {/* MapLibre's stylesheet sets `position: relative` on its container and
            beats Tailwind's layered `absolute`, which collapsed it to 0 px tall.
            The wrapper holds the position; the container only fills it. */}
        <div className="absolute inset-0">
          <div ref={canvasRef} className="h-full w-full" />
        </div>
        <Image
          src={demoMap}
          alt={
            shown === "live"
              ? ""
              : "Still of the map: Baguio on its hills, from the air"
          }
          fill
          sizes="(min-width: 1024px) 56vw, 100vw"
          className={cn("pointer-events-none object-cover transition-opacity duration-500 motion-reduce:transition-none", shown === "live" && "opacity-0")}
        />
      </div>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-border px-4 py-3">
        <p role="status" className="text-sm font-medium">
          {kind === "static" ? (
            <>
              <Text3D>The live 3D map is on the</Text3D>{" "}
              <Link href="/map" className="text-primary underline-offset-4 hover:underline">
                map page
              </Link>
              .
            </>
          ) : kind === "target" ? (
            `Showing ${target!.name} on the map`
          ) : kind === "loading" ? (
            "Loading the map…"
          ) : (
            "Pick a place below and the map flies there"
          )}
        </p>
        <span className="text-xs text-muted-foreground">
          Imagery © Esri, Maxar, Earthstar Geographics. Map data © OpenStreetMap contributors, OpenFreeMap. Terrain: Mapzen / Tilezen, AWS Open Data
        </span>
      </figcaption>
    </figure>
  );
}
