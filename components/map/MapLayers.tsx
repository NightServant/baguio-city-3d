"use client";

// Mounts all imperative map layers once the map + style are ready.
// Kept as a component so the layer hooks always run in a stable order.
import type { Map as MapLibreMap } from "maplibre-gl";
import { useMarkerLayer } from "./layers/MarkerLayer";
import { useTransitLayer } from "./layers/TransitLayer";
import { useHistoryOverlay } from "./layers/HistoryOverlay";
import { useModelLayer } from "./layers/ModelLayer";

export function MapLayers({ map, flat }: { map: MapLibreMap; flat: boolean }) {
  useMarkerLayer(map);
  useTransitLayer(map);
  useHistoryOverlay(map);
  return flat ? null : <Models map={map} />;
}

/** Its own component, so a phone's flat map never fetches three.js or a model. */
function Models({ map }: { map: MapLibreMap }) {
  useModelLayer(map);
  return null;
}
